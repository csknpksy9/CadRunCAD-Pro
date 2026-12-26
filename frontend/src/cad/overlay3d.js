// What is written over the picture of the model: sizes and tolerances (pmi.js) and marks drawn by hand (doc.marks).
import * as THREE from "three";
import { getState } from "./store";
import { gctx } from "./geom";
import { drawEntity, makeView } from "./render2d";
import { drawn, solve } from "./pmi";
import { drawMarks } from "./marks";
import { drawInfo } from "./partinfo";

export function makeOverlay(canvas, camera, controls) {
  const v = new THREE.Vector3();
  let boxes = [], was = [], solved = new Map(), of = null;
  const size = () => [canvas.clientWidth, canvas.clientHeight];
  // The place of a point of the model in the picture, in pixels from below left
  const at = (p) => { const [w, h] = size(); v.set(...p).project(camera); return [((v.x + 1) / 2) * w, ((v.y + 1) / 2) * h]; };
  const behind = (p) => v.set(...p).applyMatrix4(camera.matrixWorldInverse).z > -camera.near;
  // The point under the cursor at the depth of p
  const beside = (x, y, p) => {
    const [w, h] = size(), dir = new THREE.Vector3((x / w) * 2 - 1, 1 - (y / h) * 2, 0.5).unproject(camera).sub(camera.position).normalize(), n = camera.getWorldDirection(new THREE.Vector3());
    return camera.position.clone().addScaledVector(dir, new THREE.Vector3(...p).sub(camera.position).dot(n) / dir.dot(n)).toArray().map((c) => +c.toFixed(4));
  };
  const paint = (ctx, scale = 1) => {
    const s = getState(), [w, h] = size(), view = makeView(w / 2, h / 2, 1, w, h), L = s.showPmi !== false ? [...(s.doc.pmi || []), ...(s.draft3d ? [s.draft3d] : [])] : s.draft3d ? [s.draft3d] : [];
    if (of !== s.bodies) { of = s.bodies; solved = new Map(); }
    ctx.setTransform(scale, 0, 0, scale, 0, 0); ctx.clearRect(0, 0, w, h);
    const out = [];
    for (const e of L) {
      let r = solved.get(e);
      if (!r) { r = solve(e, s.bodies); if (e !== s.draft3d) solved.set(e, r); }
      if (r.error || [e.at, ...(r.lines || []).flat()].some(behind)) continue;
      const on = s.selPmi === e.id, d = drawn(on ? { ...e, color: "#00e5ff" } : e, r, at);
      ctx.save();
      const o = { width: on ? 1.8 : 1.2 };
      if (d.plate) { // the line is cut open behind the text
        const [x0, y0, x1, y1] = d.box, lines = { ...d.ent, geo: { ...d.ent.geo, texts: [], arrows: [] } };
        ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.rect(x0, h - y1, x1 - x0, y1 - y0); ctx.clip("evenodd"); drawEntity(ctx, view, s.doc, lines, o); ctx.restore();
        ctx.fillStyle = "rgba(18,22,31,0.72)"; ctx.fillRect(x0, h - y1, x1 - x0, y1 - y0);
        drawEntity(ctx, view, s.doc, { ...d.ent, geo: { ...d.ent.geo, lines: d.ent.geo.lines.slice(r.lines.length) } }, o);
      } else drawEntity(ctx, view, s.doc, d.ent, o);
      ctx.restore();
      out.push({ id: e.id, box: d.box });
    }
    if (s.showPmi !== false) drawInfo(ctx, s, { at, behind, h });
    drawMarks(ctx, s, { at, behind, camera, w, h });
    return out;
  };
  const draw = () => {
    const s = getState(), [w, h] = size(), k = window.devicePixelRatio || 1, now = [s.doc.pmi, s.doc.info, s.selInfo, s.doc.marks, s.doc.settings, s.bodies, s.draft3d, s.selPmi, s.showPmi, s.markup, w, h, k, gctx.look, ...camera.matrixWorldInverse.elements, camera.projectionMatrix.elements[0]];
    if (now.every((x, i) => x === was[i])) return;
    was = now;
    if (canvas.width !== Math.round(w * k) || canvas.height !== Math.round(h * k)) { canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); }
    boxes = paint(canvas.getContext("2d"), k);
  };
  // Which size or symbol lies under the cursor
  const hit = (x, y) => { const h = size()[1]; return [...boxes].reverse().find(({ box: b }) => x >= b[0] && x <= b[2] && h - y >= b[1] && h - y <= b[3])?.id || null; };
  return { draw, paint, hit, at, beside, size, again: () => { was = []; } };
}
export const lookingAt = (camera, controls) => ({ p: camera.position.toArray(), t: controls.target.toArray(), u: camera.up.toArray() });
