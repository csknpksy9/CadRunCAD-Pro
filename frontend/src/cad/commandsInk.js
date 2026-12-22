// Drawing by hand in the drawing or a sketch: each stroke becomes a clean shape.
import { register } from "./engine";
import { getState, log, setEntities } from "./store";
import { dist, samplePts } from "./geom";
import { mk } from "./ask";
import { NAMES, recognise } from "./ink";

// Ends that come close to ends drawn before meet them
function joined(e, tol) {
  const E = getState().doc.entities.filter((x) => ["line", "arc", "polyline", "spline"].includes(x.type)).filter((x) => !x.closed).flatMap((x) => { const P = samplePts(x); return [P[0], P[P.length - 1]]; }), to = (p) => E.reduce((m, q) => (dist(q, p) < (m ? dist(m, p) : tol) ? q : m), null) || p;
  if (e.type === "line") { const p1 = to(e.p1), p2 = to(e.p2); return dist(p1, p2) > tol ? { ...e, p1, p2 } : e; }
  if ((e.type === "polyline" || e.type === "spline") && !e.closed) return { ...e, pts: e.pts.map((p, i) => (i && i < e.pts.length - 1 ? p : to(p))) };
  return e;
}
register("INK", function* () {
  let raw = false;
  for (;;) {
    const r = yield { kind: "ink", msg: raw ? "Serbest çizin (düzeltilmez)" : "Fareyi basılı tutup elle çizin: çizgi, daire, dikdörtgen... Karalayarak silin <bitir>", options: [{ key: "D", label: raw ? "Düzelt" : "Düzeltme" }] };
    if (r.type === "keyword") { raw = !raw; continue; }
    if (r.type !== "ink") return;
    const e = recognise(r.pts, r.px * 2);
    if (!e) continue;
    if (e.scratch) {
      const [x0, y0, x1, y1] = e.scratch, own = getState().doc.entities.filter((x) => !x.org && x.type !== "hatch" && samplePts(x)?.filter((p) => p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1).length >= Math.max(1, 0.4 * (samplePts(x)?.length || 9)));
      if (own.length) { const ids = new Set(own.map((x) => x.id)); setEntities((l) => l.filter((x) => !ids.has(x.id))); log(`${own.length} nesne silindi`, "result"); continue; }
    }
    const made = raw || e.scratch ? { type: "spline", pts: r.pts.filter((_, i) => i % 3 === 0 || i === r.pts.length - 1) } : joined(e, r.px * 12);
    setEntities((l) => [...l, mk(made)]);
    log(`${NAMES[made.type]} oldu`, "result");
  }
}, { alias: ["MUREKKEP", "SKETCHINK", "ELCIZIMI"], mode: "2d" });
