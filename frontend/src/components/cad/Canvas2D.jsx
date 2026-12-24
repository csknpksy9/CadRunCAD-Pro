import { num } from "@/cad/dims";
import { useEffect, useRef } from "react";
import { ghostPicture } from "@/cad/ghost3d";
import { getState, setState, setEntities, subscribe, setCursor, layerOf, layerShown, runtime, expandGroups, goSpace } from "@/cad/store";
import { gripsOf } from "@/cad/grips";
import { startGrip } from "@/cad/commands2dx";
import { openValue } from "@/cad/commandsValue";
import { sizesOf, measured } from "@/cad/drive";
import { drawCons } from "@/cad/conmarks";
import { ValueBox } from "./ValueBox";
import { around, aroundPoint, entById } from "@/cad/lookup";
import { previewDim } from "@/cad/assoc";
import { respond, isActive, submitText, run, ucs, ucsDir, fromUcs, toUcs } from "@/cad/engine";
import { makeView, drawEntity, drawSmall, drawGrips, drawSnapMarker, renderOpts, inWindow } from "@/cad/render2d";
import { drawSheetFurniture, sheetGeom, titleBlock } from "@/cad/sheet";
import { activeLayout, activeVp, layoutEnts, layoutSheet, modelEnts, patchVp, vpToModel, vpToPaper } from "@/cad/spaces";
import { boxOf, snapPoints, entInter, perpFoot, tangentPts, hitDist, dist, ang, polar, rad, deg, fmt, segs, segInter, samplePts, bbox, pointInPoly, isClosed, polyArea, add, sub, mul, dot, cross, norm } from "@/cad/geom";

const visible = (doc, ents = doc.entities) => ents.filter((e) => !e.hid && layerShown(layerOf(doc, e.layer)));
const endless = (e) => e.type === "xline" || e.type === "ray";

function gridStep(scale) {
  const raw = 14 / scale, p = Math.pow(10, Math.floor(Math.log10(raw)));
  return [1, 2, 5, 10].map((k) => k * p).find((s) => s >= raw);
}

const centroid = (e) => { const p = samplePts(e).slice(0, -1), A = polyArea(p); let x = 0, y = 0; p.forEach((a, i) => { const b = p[(i + 1) % p.length], c = cross(a, b); x += (a[0] + b[0]) * c; y += (a[1] + b[1]) * c; }); return [x / (6 * A), y / (6 * A)]; };
const nearestOn = (e, w) => segs(e).reduce((b, s) => {
  const p = s.t === "line" ? add(s.a, mul(sub(s.b, s.a), Math.max(0, Math.min(1, dot(sub(w, s.a), sub(s.b, s.a)) / (dot(sub(s.b, s.a), sub(s.b, s.a)) || 1))))) : polar(s.c, s.r, ang(s.c, w));
  return !b || dist(p, w) < dist(b, w) ? p : b;
}, null);
// Directions in which a line or arc goes on past the end point p
const beyond = (ents, p) => ents.flatMap((e) => (["line", "polyline", "arc"].includes(e.type) ? segs(e).flatMap((s) => {
  if (s.t === "line") return dist(s.a, p) < 1e-6 || dist(s.b, p) < 1e-6 ? [norm(sub(s.b, s.a))] : [];
  return [s.a0, s.a1].filter((a) => dist(polar(s.c, s.r, a), p) < 1e-6).map((a) => [-Math.sin(a), Math.cos(a)]);
}) : []));

function objectSnap(ents, w, tol, pr, on, once) {
  const near = [];
  for (const e of ents) { const b = boxOf(e); if (endless(e) || (w[0] >= b[0] - tol && w[0] <= b[2] + tol && w[1] >= b[1] - tol && w[1] <= b[3] + tol)) { near.push(e); if (near.length > 60) break; } }
  let best = null;
  const consider = (p, k, bias = 0) => { if (!p || !on(k)) return; const d = dist(p, w), v = d - bias; if (d < tol && (!best || v < best.d)) best = { p, k, d: v }; };
  for (const e of near) for (const s of snapPoints(e)) consider(s.p, s.k, s.k === "end" || s.k === "cen" ? tol * 0.25 : 0);
  for (const e of near) {
    // the centre is also found from the circle itself, as people expect when they ask for it
    if (once === "cen" && e.c && hitDist(e, w) < tol) best = { p: e.c, k: "cen", d: 0 };
    if (on("gcen") && e.type === "polyline" && isClosed(e) && (once === "gcen" ? hitDist(e, w) < tol : true)) { const c = centroid(e); once === "gcen" ? (best = { p: c, k: "gcen", d: 0 }) : consider(c, "gcen"); }
  }
  if (on("int")) for (let i = 0; i < near.length && i < 25; i++) for (let j = i + 1; j < near.length && j < 25; j++) for (const p of entInter(near[i], near[j])) consider(p, "int", tol * 0.3);
  if (pr.base) for (const e of near) {
    if (hitDist(e, w) > tol) continue;
    const f = on("perp") && perpFoot(e, pr.base, w); if (f) (once === "perp" ? (best = { p: f, k: "perp", d: 0 }) : consider(f, "perp"));
    if (on("tan")) for (const t of tangentPts(e, pr.base)) (once === "tan" ? (!best || dist(t, w) < dist(best.p, w)) && (best = { p: t, k: "tan", d: 0 }) : consider(t, "tan"));
  }
  if (!best && on("near")) for (const e of near) { const p = nearestOn(e, w); if (p && dist(p, w) < tol && (!best || dist(p, w) < best.d)) best = { p, k: "near", d: dist(p, w) }; }
  return best;
}

// The point meant by the cursor at w: object snap first, then a locked angle, tracking lines, grid, ortho and polar.
function computeSnap(doc, w, v, pr, S, st) {
  // the far corner of a rectangle: anything measured from the first corner would flatten it to a line
  if (pr?.corner) { pr = { ...pr, base: undefined }; S = { ...S, angleLock: null }; }
  const tol = 12 / v.scale, once = S.snapOnce, on = (k) => (once ? once === k : S.snaps[k]);
  if ((S.osnap || once) && once !== "none" && pr) {
    let best = objectSnap(visible(doc, aroundPoint(doc.entities, w, tol)), w, tol, pr, on, once);
    if (!best && doc.space?.kind === "layout") for (const vp of doc.entities) {
      if (vp.type !== "viewport" || Math.abs(w[0] - vp.p[0]) > vp.w / 2 || Math.abs(w[1] - vp.p[1]) > vp.h / 2) continue;
      const b = objectSnap(visible(doc, aroundPoint(modelEnts(doc), vpToModel(vp, w), tol / vp.scale)), vpToModel(vp, w), tol / vp.scale, { ...pr, base: pr.base && vpToModel(vp, pr.base) }, on, once);
      if (b) best = { ...b, p: vpToPaper(vp, b.p) };
    }
    if (best) return { p: best.p, snap: best };
  }
  const base = pr?.base, X = ucsDir([1, 0]), Y = ucsDir([0, 1]), onto = (o, d) => add(o, mul(d, dot(sub(w, o), d)));
  if (S.angleLock != null && base) { const d = [Math.cos(S.angleLock), Math.sin(S.angleLock)]; return { p: onto(base, d), lines: [[base, d]] }; }
  if (S.otrack && S.osnap && pr && st.acq.length) {
    const L = st.acq.flatMap((q) => [X, Y, ...(S.snaps.ext ? q.dirs : [])].map((d) => [q.p, d]));
    if (base && S.ortho) L.push([base, X], [base, Y]);
    if (base && S.polar) for (let a = 0; a < 180; a += S.polarInc) L.push([base, ucsDir([Math.cos(rad(a)), Math.sin(rad(a))])]);
    const hit = L.map(([o, d]) => ({ o, d, p: onto(o, d) })).filter((h) => dist(h.p, w) < tol * 0.7 && dist(h.p, h.o) > 1e-9).sort((a, b) => dist(a.p, w) - dist(b.p, w));
    if (hit.length) {
      const a = hit[0], b = hit.find((h) => Math.abs(cross(h.d, a.d)) > 1e-6 && dist(h.o, a.o) > 1e-9);
      if (b) { const t = cross(sub(b.o, a.o), b.d) / cross(a.d, b.d), p = add(a.o, mul(a.d, t)); if (dist(p, w) < tol) return { p, lines: [[a.o, a.d], [b.o, b.d]], snap: { p, k: "int" } }; }
      if (!(base && S.ortho)) return { p: a.p, lines: [[a.o, a.d]] };
    }
    if (base && S.snaps.par) for (const q of st.acq) for (const d of q.dirs) { const p = onto(base, d); if (dist(p, w) < tol * 0.7 && dist(p, base) > tol) return { p, lines: [[base, d]] }; }
  }
  let p = w;
  if (S.snap) { const g = S.snapStep || gridStep(v.scale), u = toUcs(w); p = fromUcs([Math.round(u[0] / g) * g, Math.round(u[1] / g) * g]); }
  if (base && S.ortho) {
    const d = sub(p, base), x = dot(d, X), y = dot(d, Y);
    p = add(base, Math.abs(x) > Math.abs(y) ? mul(X, x) : mul(Y, y));
  } else if (base && S.polar) {
    const a = ang(base, p) - ucs().a, k = Math.round(a / rad(S.polarInc)) * rad(S.polarInc), diff = Math.abs(a - k);
    if (Math.min(diff, Math.abs(diff - Math.PI * 2)) < rad(Math.min(4, S.polarInc / 3))) { const t = k + ucs().a; return { p: polar(base, dist(base, p), t), lines: [[base, [Math.cos(t), Math.sin(t)]]] }; }
  }
  return { p };
}

const crossesRing = (e, ring, closed) => { const E = ring.slice(0, closed ? undefined : -1).map((a, i) => ({ t: "line", a, b: ring[(i + 1) % ring.length] })); return segs(e).some((s) => E.some((q) => segInter(s, q).length)); };
function inRing(e, ring, crossing) {
  const pts = samplePts(e), all = !endless(e) && pts.every((p) => pointInPoly(p, ring));
  if (all && pts.length) return true;
  return crossing && (pts.some((p) => !endless(e) && pointInPoly(p, ring)) || crossesRing(e, ring, true));
}
function inRect(e, r, crossing) {
  const b = boxOf(e);
  if (!endless(e) && b[0] >= r[0] && b[2] <= r[2] && b[1] >= r[1] && b[3] <= r[3]) return true;
  if (!crossing || (!endless(e) && (b[2] < r[0] || b[0] > r[2] || b[3] < r[1] || b[1] > r[3]))) return false;
  return inRing(e, [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]], true);
}
const usable = (doc, ents) => visible(doc, ents).filter((e) => !layerOf(doc, e.layer).locked);
// Object ids by a typed selection method; ring holds world points
runtime.pickBy = (m, ring) => {
  const { doc } = getState(), E = usable(doc);
  if (m === "ALL") return E.map((e) => e.id);
  const hit = m === "F" ? (e) => crossesRing(e, ring, false) : (e) => inRing(e, ring, m === "C" || m === "CP");
  return expandGroups(E.filter(hit).map((e) => e.id));
};
const MARK = "#0A84FF";

export const Canvas2D = () => {
  const cv = useRef(null), box = useRef(null), me = useRef(null);
  const st = useRef({ cx: 0, cy: 0, scale: 3, mouse: null, world: [0, 0], snap: null, lines: [], acq: [], pan: null, win: null, hover: null, raf: 0, key: "model", views: {}, still: null });

  useEffect(() => {
    const canvas = cv.current, S = st.current;
    const ctx = canvas.getContext("2d");
    // The paper (or model) view, and the view the cursor works in: through a viewport that is open on a layout.
    const paperView = () => makeView(S.cx, S.cy, S.scale, canvas.clientWidth, canvas.clientHeight);
    const view = () => {
      const pv = paperView(), vp = activeVp(getState().doc);
      return vp ? makeView(vp.vc[0] + (pv.cx - vp.p[0]) / vp.scale, vp.vc[1] + (pv.cy - vp.p[1]) / vp.scale, pv.scale * vp.scale, pv.w, pv.h) : pv;
    };

    // Everything that stays the same while the cursor moves, kept as a picture so that large drawings stay fluent.
    const drawStill = (ctx, W, H, s) => {
      const { doc } = s, pv = paperView(), v = view(), layout = activeLayout(doc), sel = new Set(s.selection);
      renderOpts.lw = s.lwDisplay; renderOpts.sheet = !!layout;
      ctx.fillStyle = layout ? "#3A3F4B" : "#0B0D10"; ctx.fillRect(0, 0, W, H);
      if (layout) {
        const sheet = layoutSheet(doc, layout), g = sheetGeom(sheet), [x, y] = pv.toS([0, g.H]);
        ctx.save(); ctx.translate(x, y); ctx.scale(pv.scale, pv.scale);
        ctx.fillStyle = "rgba(0,0,0,0.4)"; ctx.fillRect(2, 2, g.W, g.H); ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, g.W, g.H);
        drawSheetFurniture(ctx, sheet);
        ctx.restore();
        if (doc.space.kind === "vp") layoutEnts(doc, layout, sheet).forEach((e) => layerShown(layerOf(doc, e.layer)) && drawEntity(ctx, pv, doc, e, e.id === doc.space.vp ? { active: true } : {}));
      } else if (s.grid) {
        const g = gridStep(S.scale), C = [[0, 0], [W, 0], [W, H], [0, H]].map((q) => toUcs(v.toW(...q))), [x0, y0, x1, y1] = bbox(C), line = (a, b) => { const p = v.toS(fromUcs(a)), q = v.toS(fromUcs(b)), k = ucs().a ? 0 : 0.5; ctx.moveTo(Math.round(p[0]) + k, Math.round(p[1]) + k); ctx.lineTo(Math.round(q[0]) + k, Math.round(q[1]) + k); };
        ctx.lineWidth = 1;
        for (const [k, col] of [[1, "#14181F"], [5, "#1C222C"]]) {
          ctx.strokeStyle = col; ctx.beginPath();
          const st_ = g * k;
          for (let x = Math.floor(x0 / st_) * st_; x <= x1; x += st_) line([x, y0], [x, y1]);
          for (let y = Math.floor(y0 / st_) * st_; y <= y1; y += st_) line([x0, y], [x1, y]);
          ctx.stroke();
        }
        ctx.strokeStyle = "#3a2226"; ctx.beginPath(); line([x0, 0], [x1, 0]); ctx.stroke();
        ctx.strokeStyle = "#1f3a26"; ctx.beginPath(); line([0, y0], [0, y1]); ctx.stroke();
      }
      if (doc.space?.kind === "sketch" && s.ghost?.id === doc.space.id) { // the model behind the sketch; edges in its plane stand out
        const model = ghostPicture(s.ghost, v, window.devicePixelRatio || 1);
        if (model) { ctx.globalAlpha = 0.6; ctx.drawImage(model, 0, 0, W, H); ctx.globalAlpha = 1; }
        ctx.lineWidth = 1;
        for (const on of [false, true]) {
          ctx.strokeStyle = on ? "#8FB0D6" : model ? "#1F2937" : "#2C3747"; ctx.beginPath();
          for (const g of s.ghost.edges) if (g.on === on) g.pts.forEach((p, i) => (i ? ctx.lineTo : ctx.moveTo).apply(ctx, v.toS(p)));
          ctx.stroke();
        }
      }
      const a = v.toW(0, H), b = v.toW(W, 0), win = [a[0], a[1], b[0], b[1]];
      if (doc.space?.kind !== "vp") for (const e of around(doc.entities, win)) {
        if (sel.has(e.id) || !layerShown(layerOf(doc, e.layer)) || !inWindow(e, win)) continue;
        drawSmall(ctx, v, doc, e) || drawEntity(ctx, v, doc, e);
      }
      const many = sel.size > 1000;
      if (sel.size) for (const e of around(doc.entities, win)) if (sel.has(e.id) && inWindow(e, win)) { drawEntity(ctx, v, doc, e, { color: layout ? MARK : "#5AB0FF", dash: many ? [] : [6, 4], width: many ? 1 : 1.5 }); if (!s.prompt && s.selection.length <= 500) drawGrips(ctx, v, e); }
      renderOpts.sheet = false;
    };

    // A single selected shape shows its sizes; a click on one opens it for editing.
    const drawSizes = (s, v, layout) => {
      S.tags = [];
      const e = !s.prompt && !s.valueEdit && s.selection.length === 1 && entById(s.doc.entities, s.selection[0]);
      if (!e || layerOf(s.doc, e.layer).locked || (e.type === "insert" && s.doc.blocks[e.name]?.dyn?.length)) return; // a dynamic block has grips of its own
      ctx.font = '12px "IBM Plex Mono", monospace';
      const q = boxOf(e), c = v.toS([(q[0] + q[2]) / 2, (q[1] + q[3]) / 2]);
      for (const d of sizesOf(e)) {
        const val = measured(d), t = `${d.kind === "diameter" ? "Ø" : d.kind === "radius" ? "R" : ""}${num(val, Math.max(2, s.doc.settings.dimprec ?? 2))}`, w = ctx.measureText(t).width + 12;
        let [x, y] = v.toS(d.off);
        if (d.p1) {
          const a = v.toS(d.p1), b = v.toS(d.p2), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (L < 34) continue;
          let n = [(b[1] - a[1]) / L, (a[0] - b[0]) / L];
          if (e.type === "line" ? n[1] > 0 : n[0] * (x - c[0]) + n[1] * (y - c[1]) < 0) n = [-n[0], -n[1]];
          const k = 12 + (Math.abs(n[0]) * w) / 2 + Math.abs(n[1]) * 9; x += n[0] * k; y += n[1] * k;
        } else if (d.r * v.scale < 14) y -= d.r * v.scale + 16;
        const r = { x: x - w / 2, y: y - 9, w, h: 18, d, at: v.toW(x, y) }, on = S.mouse && S.mouse[0] >= r.x && S.mouse[0] <= r.x + w && S.mouse[1] >= r.y && S.mouse[1] <= r.y + 18;
        if (S.tags.some((o) => o.x < r.x + w && r.x < o.x + o.w && o.y < r.y + 18 && r.y < o.y + 18)) continue;
        S.tags.push(r);
        ctx.fillStyle = on ? "#0A84FF" : layout ? "rgba(255,255,255,0.92)" : "rgba(17,32,48,0.92)"; ctx.fillRect(r.x, r.y, w, 18);
        ctx.strokeStyle = "#0A84FF"; ctx.lineWidth = 1; ctx.strokeRect(r.x + 0.5, r.y + 0.5, w - 1, 17);
        ctx.fillStyle = on ? "#ffffff" : layout ? "#0A5BB5" : "#8CC8FF"; ctx.fillText(t, r.x + 6, r.y + 13);
      }
    };

    const spaceKey = (doc) => (doc.space ? `${doc.space.kind === "vp" ? "layout" : doc.space.kind}:${doc.space.id || doc.space.name}` : "model");
    const draw = () => {
      S.raf = 0;
      const W = canvas.clientWidth, H = canvas.clientHeight, dpr = window.devicePixelRatio || 1;
      if (!W || !H) return;
      if (canvas.width !== W * dpr || canvas.height !== H * dpr) { canvas.width = W * dpr; canvas.height = H * dpr; }
      const s = getState(), { doc } = s, key = spaceKey(doc);
      if (s.opened !== S.opened) { S.opened = s.opened; S.views = {}; S.back = []; } // another drawing: its layouts have views of their own
      if (key !== S.key) { // every space remembers its own zoom
        S.views[S.key] = [S.cx, S.cy, S.scale]; S.key = key; S.acq = [];
        if (S.views[key]) [S.cx, S.cy, S.scale] = S.views[key]; else return fit();
      }
      const v = view(), sig = [doc.entities, doc.model, doc.layouts, doc.layers, doc.blocks, doc.settings, doc.sheet, doc.name, doc.ltypes, doc.ucs, doc.space, s.ghost, s.selection, !s.selection.length || !s.prompt, s.grid, s.lwDisplay, s.regen, S.cx, S.cy, S.scale, W, H, dpr, runtime.fonts];
      if (!S.still || !S.sig || sig.some((x, i) => x !== S.sig[i])) {
        S.still = S.still || document.createElement("canvas");
        if (S.still.width !== canvas.width || S.still.height !== canvas.height) { S.still.width = canvas.width; S.still.height = canvas.height; }
        const c = S.still.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawStill(c, W, H, s); S.sig = sig;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(S.still, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const layout = activeLayout(doc), ink = layout ? "#1A1E27" : "#E6EDF3";
      renderOpts.lw = s.lwDisplay; renderOpts.sheet = !!layout;
      const hov = S.hover && !s.selection.includes(S.hover) && entById(doc.entities, S.hover);
      if (hov) drawEntity(ctx, v, doc, hov, { width: 2.5, outline: true });
      const pr = s.prompt;
      if (pr?.kind === "ghost" && s.ghost) for (const [g, col] of [...s.ghost.edges.filter((q) => (s.ghostSel || []).some((r) => r.e && r.i === q.ref.i && r.e.join() === q.ref.e.join())).map((q) => [q, "#BF8CFF"]), [S.ghostHover, "#00E5FF"]]) {
        if (!g) continue;
        ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.beginPath(); g.pts.forEach((p, i) => (i ? ctx.lineTo : ctx.moveTo).apply(ctx, v.toS(p))); ctx.stroke();
      }
      if (S.ink) { ctx.strokeStyle = "#FF9F0A"; ctx.lineWidth = 2; ctx.lineJoin = "round"; ctx.beginPath(); S.ink.forEach((p, i) => (i ? ctx.lineTo : ctx.moveTo).apply(ctx, v.toS(p))); ctx.stroke(); }
      if (pr?.preview && S.mouse) {
        try { const scaled = doc.entities.some((e) => e.vs); const L = pr.preview(S.world, pr.hits ? S.hit : null) || [], step = Math.ceil(L.length / 4000); for (let i = 0; i < L.length; i += step) { const q = L[i];  const e = scaled && q.type === "dim" ? previewDim(q, doc.entities) : q; drawEntity(ctx, v, doc, { layer: doc.currentLayer, ...e }, { color: ink, dash: e.ltype ? [6, 4] : [] }); } } catch (err) { /* preview of incomplete geometry */ }
      }
      renderOpts.sheet = false;
      const ray = (o, d) => { const a = v.toS(o), R = (W + H) * 2 / v.scale, b = v.toS(add(o, mul(d, dot(sub(S.world, o), d) < 0 ? -R : R))); ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); };
      if (pr?.base && S.mouse && (pr.kind === "point" || pr.kind === "dist")) {
        const a = v.toS(pr.base), b = v.toS(S.world);
        ctx.strokeStyle = "#5E6877"; ctx.lineWidth = 1; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); ctx.setLineDash([]);
      }
      if (S.lines.length && pr) { ctx.strokeStyle = "#00E676"; ctx.lineWidth = 1; ctx.setLineDash([2, 5]); S.lines.forEach(([o, d]) => ray(o, d)); ctx.setLineDash([]); }
      if (pr && s.otrack && s.osnap) { ctx.strokeStyle = "#FFB300"; ctx.lineWidth = 1; ctx.beginPath(); S.acq.forEach((q) => { const [x, y] = v.toS(q.p); ctx.moveTo(x - 4, y); ctx.lineTo(x + 4, y); ctx.moveTo(x, y - 4); ctx.lineTo(x, y + 4); }); ctx.stroke(); }
      if (S.win && S.mouse) {
        const [x0, y0] = v.toS(S.win), [x1, y1] = S.mouse, crossing = x1 < x0;
        ctx.fillStyle = crossing ? "rgba(48,209,88,0.12)" : "rgba(10,132,255,0.14)";
        ctx.strokeStyle = crossing ? "#30D158" : "#0A84FF";
        ctx.lineWidth = 1; ctx.setLineDash(crossing ? [6, 4] : []);
        ctx.fillRect(x0, y0, x1 - x0, y1 - y0); ctx.strokeRect(x0, y0, x1 - x0, y1 - y0); ctx.setLineDash([]);
      }
      const con = s.conSel && (doc.cons || []).find((o) => o.id === s.conSel);
      if (con) for (const id of new Set(con.a.map((r) => r[0]))) { const e = entById(doc.entities, id); if (e) drawEntity(ctx, v, doc, e, { color: "#FFB300", width: 2 }); }
      if (doc.space?.kind === "block") for (const q of doc.blocks[doc.space.name]?.dyn || []) { // the parameters of the open block
        const at = v.toS(q.p || q.p2), L = q.k === "vis" ? [] : q.k === "rotate" ? [q.c, q.p] : [q.p1, q.p2];
        ctx.strokeStyle = ctx.fillStyle = "#00B8D9"; ctx.lineWidth = 1.2; ctx.setLineDash([6, 3]); ctx.beginPath(); L.forEach((p, i) => (i ? ctx.lineTo : ctx.moveTo).apply(ctx, v.toS(p)));
        if (q.box) { const a = v.toS([q.box[0], q.box[3]]), b = v.toS([q.box[2], q.box[1]]); ctx.rect(a[0], a[1], b[0] - a[0], b[1] - a[1]); }
        ctx.stroke(); ctx.setLineDash([]); ctx.font = '11px "IBM Plex Sans", sans-serif'; ctx.fillText(q.name, at[0] + 8, at[1] - 8);
      }
      drawSizes(s, v, layout);
      S.marks = s.mode === "2d" ? drawCons(ctx, v, doc, { W, H, paper: !!layout, sel: s.conSel, mouse: !pr && S.mouse, shown: (e) => !e.hid && layerShown(layerOf(doc, e.layer)) }) : [];
      const ve = s.valueEdit;
      if (ve && box.current) { const [x, y] = v.toS(ve.at), b = box.current; b.style.left = `${Math.max(4, Math.min(W - b.offsetWidth - 4, x - b.offsetWidth / 2))}px`; b.style.top = `${Math.max(4, Math.min(H - b.offsetHeight - 4, y - 14))}px`; }
      if (S.snap) drawSnapMarker(ctx, v, S.snap);
      // UCS icon: at the origin of a moved coordinate system, otherwise in the corner
      if (!layout) {
        const u = doc.ucs, at = u ? v.toS(u.o) : null, o = at && at[0] > 20 && at[0] < W - 60 && at[1] > 60 && at[1] < H - 10 ? at : [24, H - 24], a = u?.a || 0, tip = (t, r) => [o[0] + r * Math.cos(t), o[1] - r * Math.sin(t)];
        ctx.lineWidth = 2; ctx.font = '11px "IBM Plex Mono", monospace';
        for (const [t, col, n] of [[a, "#FF453A", "X"], [a + Math.PI / 2, "#30D158", "Y"]]) { ctx.strokeStyle = ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(...o); ctx.lineTo(...tip(t, 46)); ctx.stroke(); const [x, y] = tip(t, 54); ctx.fillText(n, x - 3, y + 4); }
      }
      // crosshair
      if (S.mouse) {
        const [x, y] = v.toS(S.world), pickMode = !pr || pr.kind === "select" || pr.kind === "entity";
        ctx.lineWidth = 1; ctx.strokeStyle = layout ? "rgba(60,72,92,0.8)" : "rgba(230,237,243,0.85)"; ctx.beginPath();
        ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); ctx.stroke();
        if (pickMode) { ctx.strokeStyle = ink; ctx.strokeRect(x - 5, y - 5, 10, 10); }
        const tag = (t, bx, by, col = "#C9D1D9") => { const w = ctx.measureText(t).width + 12; ctx.fillStyle = "rgba(30,34,43,0.95)"; ctx.fillRect(bx, by, w, 20); ctx.strokeStyle = "#3E485C"; ctx.strokeRect(bx, by, w, 20); ctx.fillStyle = col; ctx.fillText(t, bx + 6, by + 14); return w; };
        if (pr?.msg) {
          ctx.font = '11px "IBM Plex Sans", sans-serif';
          tag(pr.msg.length > 60 ? `${pr.msg.slice(0, 60)}…` : pr.msg, x + 18, y + 18);
          if (s.dyn && ["point", "dist"].includes(pr.kind)) {
            const u = toUcs(S.world), t = pr.base ? [fmt(dist(pr.base, S.world), 3), `${fmt(((deg(ang(pr.base, S.world) - ucs().a) % 360) + 360) % 360, 2)}°`] : [fmt(u[0], 3), fmt(u[1], 3)];
            let bx = x + 18; for (const q of t) bx += tag(q, bx, y + 42, "#00E5FF") + 4;
          }
        }
      }
    };
    const redraw = () => { if (!S.raf) S.raf = requestAnimationFrame(draw); };

    const fit = () => {
      const { doc } = getState(), layout = activeLayout(doc), ents = visible(doc), CW = canvas.clientWidth, CH = canvas.clientHeight;
      if (spaceKey(doc) !== S.key) { S.views[S.key] = [S.cx, S.cy, S.scale]; S.key = spaceKey(doc); S.acq = []; }
      if (layout) {
        const g = sheetGeom(layoutSheet(doc, layout));
        S.cx = g.W / 2; S.cy = g.H / 2; S.scale = Math.min(CW / g.W, CH / g.H) * 0.94;
        return redraw();
      }
      const back = getState().ghost && getState().ghost.id === doc.space?.id ? getState().ghost.edges.flatMap((g) => g.pts) : [];
      if (!ents.some((e) => !e.org) && !back.length) { if (doc.space?.kind === "sketch") { S.cx = 0; S.cy = 0; S.scale = Math.max(0.5, canvas.clientWidth / 300); return redraw(); } S.cx = 100; S.cy = 60; S.scale = Math.max(0.5, canvas.clientWidth / 300); return redraw(); }
      const b = bbox([...back, ...ents.flatMap((e) => { const q = boxOf(e); return [[q[0], q[1]], [q[2], q[3]]]; })].filter((p) => isFinite(p[0]) && Math.abs(p[0]) < 1e7));
      S.cx = (b[0] + b[2]) / 2; S.cy = (b[1] + b[3]) / 2;
      S.scale = Math.min(canvas.clientWidth / Math.max(b[2] - b[0], 1e-3), canvas.clientHeight / Math.max(b[3] - b[1], 1e-3)) * 0.85;
      redraw();
    };
    S.cx = 100; S.cy = 60; S.scale = Math.max(1, canvas.clientWidth / 320);
    // Zooming and panning inside an open, unlocked viewport changes what it shows; elsewhere it moves the sheet or model.
    const openVp = () => { const vp = activeVp(getState().doc); return vp && !vp.locked ? vp : null; };
    // steps of the wheel or of a drag count as one; a new command always is a step of its own
    const remember = (own) => { const t = Date.now(); if ((own || t - (S.moved || 0) > 600) && !openVp()) { S.back = [...(S.back || []).slice(-30), [S.key, S.cx, S.cy, S.scale]]; } S.moved = t; };
    const zoomAt = (k, w) => {
      remember();
      const vp = openVp();
      if (vp) return setState((s) => ({ doc: patchVp(s.doc, { scale: vp.scale * k, vc: add(w, mul(sub(vp.vc, w), 1 / k)) }) }));
      const pv = paperView(), c = pv.toW(...view().toS(w)), n = Math.min(Math.max(S.scale * k, 1e-5), 1e6), q = S.scale / n;
      S.cx = c[0] + (S.cx - c[0]) * q; S.cy = c[1] + (S.cy - c[1]) * q; S.scale = n;
      redraw();
    };
    const pan = (d) => {
      remember();
      const vp = openVp(), other = activeVp(getState().doc);
      if (vp) return setState((s) => ({ doc: patchVp(s.doc, { vc: sub(vp.vc, d) }) }));
      const k = other ? other.scale : 1;
      S.cx -= d[0] * k; S.cy -= d[1] * k; redraw();
    };
    const zoom = (k) => zoomAt(k, view().toW(canvas.clientWidth / 2, canvas.clientHeight / 2));
    const window_ = (a, b) => { // shows the rectangle between two points of the current space
      const v = view(), w = Math.abs(b[0] - a[0]) || 1, h = Math.abs(b[1] - a[1]) || 1, c = mul(add(a, b), 0.5), vp = activeVp(getState().doc);
      if (vp && !vp.locked) return setState((s) => ({ doc: patchVp(s.doc, { vc: c, scale: Math.min(vp.w / w, vp.h / h) }) }));
      remember(true);
      const q = paperView().toW(...v.toS(c));
      S.scale *= Math.min(canvas.clientWidth / w, canvas.clientHeight / h) / v.scale; S.cx = q[0]; S.cy = q[1];
      redraw();
    };
    const back = () => { const b = (S.back || []).pop(); if (!b || b[0] !== S.key) return false; [, S.cx, S.cy, S.scale] = b; redraw(); return true; };
    const place = () => ({ key: S.key, cx: S.cx, cy: S.cy, scale: S.scale });
    const restore = (p) => { remember(true); S.cx = p.cx; S.cy = p.cy; S.scale = p.scale; redraw(); };
    const self = { dropWindow: () => { S.win = null; redraw(); }, fit, redraw, refresh: () => { S.sig = null; redraw(); }, zoom, pan, window: window_, back, place, restore, scaleTo: (k) => zoom(k / view().scale) };
    runtime.view2d = me.current = self;
    canvas.addEventListener("mouseenter", () => { runtime.view2d = self; });

    const pickEnt = (w, locked) => {
      const s = getState(), tol = 7 / view().scale;
      let best = null, bd = tol;
      for (const e of visible(s.doc, aroundPoint(s.doc.entities, w, tol))) {
        if (!locked && layerOf(s.doc, e.layer).locked) continue;
        const b = boxOf(e);
        if (!endless(e) && (w[0] < b[0] - tol || w[0] > b[2] + tol || w[1] < b[1] - tol || w[1] > b[3] + tol)) continue;
        // a hatch gives way to anything else within reach, such as its own boundary
        const h = hitDist(e, w), d = e.type === "hatch" && h <= tol ? tol : h;
        if (d < bd || (d === bd && (!best || e.type !== "hatch"))) { bd = d; best = e; }
      }
      return best;
    };
    const under = (w) => { const tol = 7 / view().scale; return usable(getState().doc, aroundPoint(getState().doc.entities, w, tol)).filter((e) => { const b = boxOf(e); return (endless(e) || (w[0] >= b[0] - tol && w[0] <= b[2] + tol && w[1] >= b[1] - tol && w[1] <= b[3] + tol)) && hitDist(e, w) <= tol; }); };

    const nearGhost = (w) => {
      const tol = 8 / view().scale; let best = null, bd = tol;
      for (const g of getState().ghost?.edges || []) for (let i = 1; i < g.pts.length; i++) {
        const a = g.pts[i - 1], u = sub(g.pts[i], a), k = Math.max(0, Math.min(1, dot(sub(w, a), u) / (dot(u, u) || 1))), d = dist(w, add(a, mul(u, k))) + (g.on ? 0 : tol * 0.2);
        if (d < bd) { bd = d; best = g; }
      }
      return best;
    };
    const local = (ev) => { const r = canvas.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };

    // Resting on a snap point for a moment marks it for tracking; resting on it again lets it go.
    const acquire = (s, wants) => {
      if (!wants) { S.acq = []; S.restKey = null; return; }
      const q = S.snap && ["end", "mid", "cen", "node", "quad", "int", "ins", "gcen"].includes(S.snap.k) && !S.lines.length ? S.snap.p : null, k = q && q.join();
      if (k === S.restKey) return;
      S.restKey = k; clearTimeout(S.rest);
      if (q && s.otrack) S.rest = setTimeout(() => {
        const i = S.acq.findIndex((a) => dist(a.p, q) < 1e-9);
        if (i >= 0) S.acq.splice(i, 1); else S.acq = [...S.acq.slice(-6), { p: q, dirs: beyond(visible(getState().doc, aroundPoint(getState().doc.entities, q, 1e-5)).filter((e) => { const b = boxOf(e), t = 1e-6; return q[0] >= b[0] - t && q[0] <= b[2] + t && q[1] >= b[1] - t && q[1] <= b[3] + t; }), q) }];
        redraw();
      }, 350);
    };

    const onMove = (ev) => {
      const m = local(ev);
      if (S.ink) { const p = view().toW(...m), l = S.ink[S.ink.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) * view().scale > 2) S.ink.push(p); }
      if (S.pan) { const k = view().scale, d = [(m[0] - S.pan[0]) / k, -(m[1] - S.pan[1]) / k]; S.pan = m; if (d[0] || d[1]) pan(d); }
      S.mouse = m;
      const s = getState(), raw = view().toW(...m), pr = s.prompt;
      const wantsPoint = pr && ["point", "dist", "point3d"].includes(pr.kind);
      const r = wantsPoint ? computeSnap(s.doc, raw, view(), pr, s, S) : { p: raw };
      S.world = r.p; S.snap = r.snap || null; S.lines = r.lines || [];
      acquire(s, wantsPoint);
      S.ghostHover = pr?.kind === "ghost" ? nearGhost(raw) : null;
      S.hover = pr?.kind !== "ghost" && !wantsPoint && !S.win && !S.pan ? pickEnt(raw)?.id || null : null;
      const over = wantsPoint && pr.hits ? pickEnt(raw) : null; // a dimension being placed may take a second object
      S.hit = over ? { id: over.id, p: raw } : null;
      setCursor(S.world);
      redraw();
    };

    const finishWindow = (m) => {
      const a = S.win, b = view().toW(...m), crossing = m[0] < view().toS(a)[0];
      const r = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
      S.win = null;
      const s = getState();
      const ids = usable(s.doc, around(s.doc.entities, r)).filter((e) => inRect(e, r, crossing)).map((e) => e.id);
      const got = expandGroups(ids);
      setState({ selection: s.removing ? s.selection.filter((i) => !got.includes(i)) : [...new Set([...s.selection, ...got])], selWin: r });
    };

    const onDown = (ev) => {
      canvas.focus();
      const m = local(ev);
      if (ev.button === 1) { S.pan = S.midAt = m; ev.preventDefault(); return; }
      if (ev.button !== 0) return;
      ev.preventDefault(); // the canvas has the focus already; a value box opened by this click must keep its own
      const s = getState(), pr = s.prompt, w = view().toW(...m);
      if (pr && ["point", "dist", "point3d"].includes(pr.kind)) {
        onMove(ev);
        S.press = m;
        return respond(pr.kind === "point3d" ? { type: "point3d", p: [...S.world, 0] } : { type: "point", p: S.world, ...(pr.hits && S.hit ? { hit: S.hit } : {}) });
      }
      if (pr?.kind === "ink") { S.ink = [w]; return; }
      if (pr?.kind === "entity") { const e = pickEnt(w, pr.locked); if (e) respond({ type: "entity", id: e.id, p: w, shift: ev.shiftKey }); return; }
      if (pr?.kind === "ghost") { const g = nearGhost(w); if (g) respond({ type: "ghost", ref: g.ref }); return; }
      if (pr && pr.kind !== "select") return;
      if (S.win) return finishWindow(m);
      if (!pr && ev.detail > 1 && s.selection.length) return; // the second press of a double click is no grip
      if (!pr && !ev.shiftKey) { const t = (S.tags || []).find((q) => m[0] >= q.x && m[0] <= q.x + q.w && m[1] >= q.y && m[1] <= q.y + q.h); if (t) { ev.preventDefault(); return openValue(t.d, t.at); } }
      if (!pr) {
        const c = (S.marks || []).find((q) => m[0] >= q.x && m[0] <= q.x + q.w && m[1] >= q.y && m[1] <= q.y + q.h);
        if (c) return setState({ conSel: c.id, selection: [] });
        if (s.conSel) setState({ conSel: null });
      }
      if (!pr && s.selection.length && !ev.shiftKey) {
        const tol = 6 / view().scale;
        for (const id of s.selection) {
          const ent = entById(s.doc.entities, id);
          const g = ent && gripsOf(ent).find((q) => Math.abs(q.p[0] - w[0]) < tol && Math.abs(q.p[1] - w[1]) < tol);
          if (g?.act) return setEntities((l) => l.map((x) => (x.id === id ? g.act() : x)));
          if (g) { startGrip(id, g); return; }
        }
      }
      let e = pickEnt(w);
      // Ctrl+click goes through the objects lying on top of each other
      if (e && ev.ctrlKey) { const L = under(w), i = L.findIndex((x) => s.selection.includes(x.id)); e = L[(i + 1) % L.length]; return setState({ selection: expandGroups([e.id]), selWin: null }); }
      if (e) {
        const sel = s.selection, grp = expandGroups([e.id]);
        setState({ selection: ev.shiftKey || s.removing ? sel.filter((i) => !grp.includes(i)) : [...new Set([...sel, ...grp])], selWin: null });
      } else { S.win = w; S.downAt = m; }
      redraw();
    };
    const onUp = (ev) => {
      if (ev.button === 1) S.pan = null;
      if (ev.button === 0 && S.ink) { const pts = S.ink; S.ink = null; if (getState().prompt?.kind === "ink") respond({ type: "ink", pts, px: 1 / view().scale }); redraw(); return; }
      // a rectangle or circle may also be drawn by holding the button down
      const pr = getState().prompt, p = S.press;
      if (ev.button === 0) S.press = null;
      if (ev.button === 0 && p && (pr?.corner || pr?.drag)) { const m = local(ev); if (Math.hypot(m[0] - p[0], m[1] - p[1]) > 10) { onMove(ev); return respond({ type: "point", p: S.world, ...(pr.hits && S.hit ? { hit: S.hit } : {}) }); } }
      if (ev.button === 0 && S.win && S.downAt) {
        const m = local(ev);
        if (Math.hypot(m[0] - S.downAt[0], m[1] - S.downAt[1]) > 6) finishWindow(m);
        S.downAt = null;
      }
    };
    const onWheel = (ev) => {
      ev.preventDefault();
      zoomAt(ev.deltaY < 0 ? 1.18 : 1 / 1.18, view().toW(...local(ev)));
      onMove(ev);
    };
    const onCtx = (ev) => { ev.preventDefault(); if (isActive() || !getState().selection.length) submitText(""); };
    const onLeave = () => { S.mouse = null; S.snap = null; redraw(); };
    // double middle click fits the view; the click that ends a pan does not count
    const onDbl = (ev) => {
      if (ev.button !== 1) return;
      const m = local(ev), still = S.midAt && Math.hypot(m[0] - S.midAt[0], m[1] - S.midAt[1]) < 4, t = Date.now();
      if (still && t - (S.midT || 0) < 450) { S.midT = 0; fit(); } else S.midT = still ? t : 0;
    };
    const onDblClick = (ev) => {
      if (isActive()) return;
      const { doc } = getState(), at = local(ev), w = view().toW(...at);
      if (doc.space?.kind === "vp") { // outside the open viewport goes back to the paper
        const p = paperView().toW(...at), vp = activeVp(doc);
        if (!vp || Math.abs(p[0] - vp.p[0]) > vp.w / 2 || Math.abs(p[1] - vp.p[1]) > vp.h / 2) return goSpace({ kind: "layout", id: doc.space.id });
      }
      const e = pickEnt(w);
      if (!e || e.type === "viewport") {
        const vp = doc.space?.kind === "layout" && [...doc.entities].reverse().find((x) => x.type === "viewport" && Math.abs(w[0] - x.p[0]) <= x.w / 2 && Math.abs(w[1] - x.p[1]) <= x.h / 2);
        const sheet = doc.space?.kind === "layout" && layoutSheet(doc), g = sheet && sheetGeom(sheet), f = g?.frame; // the title block and the frame open the page setup
        if (sheet && sheet.frame !== false && w[0] > 0 && w[0] < g.W && w[1] > 0 && w[1] < g.H && (w[0] < f.x || w[0] > f.x + f.w || w[1] > g.H - f.y || w[1] < g.H - f.y - f.h || (w[0] > titleBlock(sheet).x && w[1] < g.H - titleBlock(sheet).y))) return run("PLOT");
        if (vp) goSpace({ kind: "vp", id: doc.space.id, vp: vp.id });
        return;
      }
      if (e.type === "dim" && !layerOf(doc, e.layer).locked) { setState({ selection: [] }); return openValue(e); }
      const cmd = e.type === "sym" ? "SYMEDIT" : e.type === "table" ? "TABLEDIT" : e.type === "hatch" ? "HATCHEDIT" : e.type === "insert" ? "EATTEDIT" : ["text", "dim", "leader"].includes(e.type) ? "TEXTEDIT" : null;
      if (cmd) { setState({ selection: [] }); run(cmd); respond({ type: "entity", id: e.id, p: w }); }
    };
    canvas.addEventListener("dblclick", onDblClick);

    canvas.addEventListener("mousemove", onMove);
    canvas.addEventListener("mousedown", onDown);
    window.addEventListener("mouseup", onUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("contextmenu", onCtx);
    canvas.addEventListener("mouseleave", onLeave);
    canvas.addEventListener("auxclick", onDbl);
    const ro = new ResizeObserver(redraw); ro.observe(canvas);
    let last = {};
    const unsub = subscribe(() => {
      const s = getState();
      if (s.zoomFit2d !== last.zf) { last.zf = s.zoomFit2d; if (s.zoomFit2d) setTimeout(fit, 0); }
      if (s.zoomWindow !== last.zw && s.zoomWindow) {
        last.zw = s.zoomWindow;
        window_(...s.zoomWindow);
      }
      if (!s.prompt || s.prompt.kind !== "select") S.win = s.prompt ? null : S.win;
      redraw();
    });
    document.fonts?.ready.then(() => { runtime.fonts = true; redraw(); });
    redraw();
    return () => {
      unsub(); clearTimeout(S.rest); ro.disconnect();
      canvas.removeEventListener("mousemove", onMove); canvas.removeEventListener("mousedown", onDown);
      window.removeEventListener("mouseup", onUp); canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("contextmenu", onCtx); canvas.removeEventListener("mouseleave", onLeave);
      canvas.removeEventListener("auxclick", onDbl);
    };
  }, []);

  return (
    <>
      <canvas ref={cv} tabIndex={0} data-testid="cad-canvas-2d" className="block h-full w-full outline-none" style={{ cursor: "none" }} />
      <ValueBox box={box} me={me} />
    </>
  );
};
