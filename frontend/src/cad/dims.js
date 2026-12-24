// Geometry of dimensions and leaders in the ISO 129-1 manner, plus their tolerance text.
import { add, sub, mul, dot, len, dist, norm, perp, mid, ang, polar, span, angleIn, deg, fmt, eff, gctx, EPS } from "./geom";
import { textWidth } from "./font";
import { fit, isFit } from "./iso286";

export const num = (v, dec = 4, sep = gctx.dec) => fmt(v, dec).replace(".", sep);
const readable = (a) => { let r = Math.atan2(Math.sin(a), Math.cos(a)); if (r > Math.PI / 2 + 1e-6) r -= Math.PI; else if (r <= -Math.PI / 2 + 1e-6) r += Math.PI; return r; };

// ---------- tolerances ----------
// Text form: "H7", "H7/g6", "H7!" (show deviations), "±0,1", "+0,2/-0,1", "lim +0,2/-0,1", "[]" (theoretically exact), "()" (auxiliary)
export function parseTol(raw) {
  const s = String(raw || "").trim().replace(/−/g, "-");
  if (!s) return null;
  if (s === "[]") return { t: "ted" };
  if (s === "()") return { t: "ref" };
  const n = "([+-]?\\s*\\d+(?:[.,]\\d+)?)", v = (x) => +x.replace(/\s/g, "").replace(",", ".");
  let m = /^(?:±|\+\/?-|%%p)\s*(\d+(?:[.,]\d+)?)$/i.exec(s);
  if (m) return { t: "sym", up: v(m[1]) };
  m = new RegExp(`^(lim\\s+)?${n}(?:\\s*/\\s*|\\s+)${n}$`, "i").exec(s);
  if (m) { const a = v(m[2]), b = v(m[3]); return { t: m[1] ? "lim" : "dev", up: Math.max(a, b), lo: Math.min(a, b) }; }
  const show = s.endsWith("!"), c = show ? s.slice(0, -1) : s;
  return c.split("/").every(isFit) && c.split("/").length <= 2 ? { t: "fit", code: c, show: show && !c.includes("/") } : undefined;
}
export function tolText(t) {
  if (!t) return "";
  const s = (x) => (x > 0 ? "+" : "") + num(x);
  switch (t.t) {
    case "ted": return "[]";
    case "ref": return "()";
    case "sym": return `±${num(t.up)}`;
    case "fit": return `${t.code}${t.show ? "!" : ""}`;
    default: return `${t.t === "lim" ? "lim " : ""}${s(t.up)}/${s(t.lo)}`;
  }
}
const decimals = (x) => (fmt(x, 5).split(".")[1] || "").length;
const signed = (v, d, sep) => (v ? (v > 0 ? "+" : "-") + Math.abs(v).toFixed(d).replace(".", sep) : "0");

// Text of a dimension as runs relative to its left baseline: [{ s, x, y, h }] in units of the text height
export function label(e, sym, drawn, unit = "", dec = e.prec ?? gctx.prec) {
  const sep = e.dsep || gctx.dec, value = unit ? drawn : (drawn / (e.vs || 1)) * (e.lfac || 1); // vs: enlargement of the detail view being measured
  const n = (e.zeros ? value.toFixed(dec).replace(".", sep) : num(value, dec, sep)) + unit, tol = e.tol, runs = [];
  let s = (e.pre || "") + (e.text ? e.text.split("<>").join(sym + n) : sym + n), w;
  const put = (t, x, y, h) => { runs.push({ s: t, x, y, h }); return x + textWidth(t, h); };
  let dev = tol?.t === "dev" ? [tol.up, tol.lo] : null;
  if (tol?.t === "fit") { s += ` ${tol.code}`; if (tol.show) dev = fit(value, tol.code); }
  if (tol?.t === "sym") s += ` ±${num(tol.up, 4, sep)}${unit}`;
  if (tol?.t === "ref") s = `(${s})`;
  if (tol?.t === "lim") {
    const d = Math.max(decimals(value + tol.up), decimals(value + tol.lo)), at = (x) => (e.pre || "") + sym + (value + x).toFixed(d).replace(".", sep) + unit;
    w = Math.max(put(at(tol.up), 0, 1.4, 1), put(at(tol.lo), 0, 0, 1));
  } else {
    w = put(s, 0, 0, 1);
    if (dev) { const d = Math.max(...dev.map(decimals)); w = Math.max(put(signed(dev[0], d, sep), w + 0.35, 0.6, 0.7), put(signed(dev[1], d, sep), w + 0.35, -0.25, 0.7)); }
  }
  if (e.suf) w = put(e.suf, w + 0.35, 0, 1);
  return { runs, w, h: tol?.t === "lim" ? 2.4 : dev ? 1.3 : 1, boxed: tol?.t === "ted", s };
}

// What a chamfer dimension says: its size and the angle to the direction it is measured in
export function chamferText(e) {
  const u = linearDir(e), v = sub(e.p2, e.p1), a = deg(Math.atan2(Math.abs(u[0] * v[1] - u[1] * v[0]), Math.abs(dot(u, v))));
  return `<>×${num(a, 1, e.dsep || gctx.dec)}°`;
}
export function linearDir(e) {
  if (e.kind === "aligned") return norm(sub(e.p2, e.p1));
  if (typeof e.rotated === "number") return [Math.cos(e.rotated), Math.sin(e.rotated)];
  if (e.rotated) return e.rotated === "h" ? [1, 0] : [0, 1];
  // As in AutoCAD: a dimension line beyond the points in y measures horizontally, beyond them in x vertically.
  const out = (k) => Math.max(Math.min(e.p1[k], e.p2[k]) - e.off[k], e.off[k] - Math.max(e.p1[k], e.p2[k]), 0);
  const dx = Math.abs(e.p2[0] - e.p1[0]), dy = Math.abs(e.p2[1] - e.p1[1]), m = mid(e.p1, e.p2);
  if (dy < EPS) return [1, 0];
  if (dx < EPS) return [0, 1];
  const ox = out(0), oy = out(1);
  const horiz = ox || oy ? oy >= ox : Math.abs(e.off[1] - m[1]) / dy >= Math.abs(e.off[0] - m[0]) / dx;
  return horiz ? [1, 0] : [0, 1];
}

// A straight piece without the stretch of half-length g around p (dimension break)
function gapAt([a, b], p, g) {
  const L = dist(a, b), u = norm(sub(b, a)), t = dot(sub(p, a), u);
  if (L < EPS || t < 0 || t > L || Math.abs(dot(sub(p, a), perp(u))) > 1e-4 * Math.max(1, L)) return [[a, b]];
  return [t - g > EPS && [a, add(a, mul(u, t - g))], t + g < L - EPS && [add(a, mul(u, t + g)), b]].filter(Boolean);
}
// Other ends than the filled arrow: open arrow, oblique stroke, dot or nothing
export const ARROWS = [["", "Dolu ok"], ["open", "Açık ok"], ["tick", "Eğik çizgi"], ["dot", "Nokta"], ["none", "Yok"]];
function arrowheads(out, kind, T) {
  if (!kind) return out;
  const A = T * 0.9;
  for (const { p, dir } of out.arrows) {
    const n = perp(dir), at = (x, y) => add(p, add(mul(dir, x * A), mul(n, y * A)));
    if (kind === "open") out.lines.push([at(-1, 0.27), p, at(-1, -0.27)]);
    if (kind === "tick") out.lines.push([at(-0.4, -0.4), at(0.4, 0.4)]);
    if (kind === "dot") (out.fills = out.fills || []).push(Array.from({ length: 20 }, (_, i) => polar(p, A * 0.22, (i * Math.PI) / 10)));
  }
  return { ...out, arrows: [] };
}

export function dimGeom(ent) {
  const e = eff(ent), T = e.th || 2.5, A = T * 0.9, gap = T * 0.4;
  const out = { lines: [], arrows: [], arcs: [], texts: [], text: { p: [0, 0], s: "", rot: 0, w: 0, value: 0 } };
  const arrow = (p, dir) => out.arrows.push({ p, dir });
  // Places the label with its baseline centre at p.
  const place = (p, rot, L, value) => {
    rot = e.tRot ?? rot;
    const u = [Math.cos(rot), Math.sin(rot)], n = perp(u), w = L.w * T, c = add(add(p, e.tOff || [0, 0]), mul(n, L.boxed ? T * 0.35 : 0));
    const at = (x, y) => add(add(c, mul(u, x - w / 2)), mul(n, y));
    L.runs.forEach((r) => out.texts.push({ p: at(r.x * T, r.y * T), s: r.s, h: r.h * T, rot }));
    if (L.boxed || e.inspect) {
      const x0 = -T * 0.4, x1 = w + T * 0.4, y0 = -T * 0.35, y1 = L.h * T + T * 0.35;
      if (L.boxed) out.lines.push([at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1), at(x0, y0)]);
      if (e.inspect) {
        const r = (y1 - y0) / 2, ym = (y0 + y1) / 2;
        out.lines.push([at(x0, y0), at(x1, y0)], [at(x0, y1), at(x1, y1)]);
        out.arcs.push({ c: at(x0, ym), r, a0: rot + Math.PI / 2, a1: rot + Math.PI * 1.5 }, { c: at(x1, ym), r, a0: rot - Math.PI / 2, a1: rot + Math.PI / 2 });
      }
    }
    out.text = { p: c, s: L.s, rot, w, value, h: L.h * T };
  };

  if (e.kind === "linear" || e.kind === "aligned") {
    const dir = linearDir(e), n = perp(dir), off = dot(sub(e.off, e.p1), n);
    // extension lines are square to the dimension line, or lie at the angle e.obl
    const slant = e.obl != null && Math.abs(Math.sin(e.obl - Math.atan2(dir[1], dir[0]))) > 0.05 ? off / dot([Math.cos(e.obl), Math.sin(e.obl)], n) : null;
    const d1 = slant == null ? add(e.p1, mul(n, off)) : polar(e.p1, slant, e.obl), d2 = add(d1, mul(dir, dot(sub(e.p2, e.p1), dir))), value = dist(d1, d2);
    const L = label(e.ch && !e.text ? { ...e, text: chamferText(e) } : e, "", value), w = L.w * T, u = value > EPS ? norm(sub(d2, d1)) : dir, tight = value < 2.6 * A;
    const ext = (p, d) => { const v = sub(d, p), l = len(v); if (l < EPS) return; const k = mul(v, 1 / l); out.lines.push([add(p, mul(k, Math.min(e.exo ?? T * 0.25, l))), add(d, mul(k, e.exe ?? T * 0.8))]); };
    ext(e.p1, d1); ext(e.p2, d2);
    const rot = readable(Math.atan2(u[1], u[0])), ur = [Math.cos(rot), Math.sin(rot)], fwd = dot(u, ur) > 0, end = fwd ? d2 : d1, start = fwd ? d1 : d2;
    const outside = w > value - T * 0.2, tail = tight ? 2 * A : 0, reach = outside && !e.tOff ? tail + w + T * 0.8 : tail;
    arrow(start, mul(ur, tight ? 1 : -1)); arrow(end, mul(ur, tight ? -1 : 1));
    if (tight) out.lines.push([start, sub(start, mul(ur, 2 * A))]);
    if (reach) out.lines.push([end, add(end, mul(ur, reach))]);
    out.dl = [d1, d2];
    const central = e.tad === "center" && !outside && !e.tOff && !L.boxed;
    if (central) { const m = mid(d1, d2), k = mul(u, w / 2 + T * 0.3); out.lines.push([d1, sub(m, k)], [add(m, k), d2]); } else out.lines.push([d1, d2]);
    const c = outside ? add(end, mul(ur, tail + T * 0.4 + w / 2)) : mid(d1, d2);
    place(add(c, mul(perp(ur), central ? -T / 2 : gap)), rot, L, value);
  } else if (e.kind === "radius" || e.kind === "diameter" || e.kind === "jogged") {
    const a = ang(e.c, e.off), v = [Math.cos(a), Math.sin(a)], p = polar(e.c, e.r, a), far = dist(e.off, e.c), dia = e.kind === "diameter", value = dia ? e.r * 2 : e.r;
    const L = label(e, dia ? "Ø" : "R", value), w = L.w * T, inside = far <= e.r;
    let from = dia ? polar(e.c, e.r, a + Math.PI) : e.c;
    if (e.kind === "jogged") {
      const o = e.jog || polar(e.c, e.r * 0.3, a + 0.6), m1 = add(o, mul(sub(p, o), 0.45)), m2 = add(m1, mul(perp(norm(sub(p, o))), T * 0.8));
      out.lines.push([o, m1], [m1, m2]); from = m2;
    }
    if (dia) arrow(from, mul(v, -1));
    arrow(p, e.kind === "jogged" ? norm(sub(p, from)) : v);
    if (inside) {
      // text above the dimension line, centred between its ends unless the pick is nearer the circle
      const rot = readable(a), room = Math.max(0, e.r - w / 2 - A * 1.2), c = dia ? polar(e.c, Math.min(far, room), a) : polar(e.c, e.r / 2, a);
      out.lines.push([from, p]);
      place(add(e.kind === "jogged" ? mid(from, p) : c, mul(perp([Math.cos(rot), Math.sin(rot)]), gap)), rot, L, value);
    } else {
      const s = v[0] >= -1e-9 ? 1 : -1, q = e.off;
      out.lines.push([from, p], [p, q], [q, add(q, [s * (w + T * 0.6), 0])]);
      place(add(q, [s * (w / 2 + T * 0.3), gap]), 0, L, value);
    }
  } else if (e.kind === "arclen" || e.kind === "angular") {
    let a0 = e.a0, a1 = e.a1, r = Math.max(dist(e.c, e.off), 1e-6);
    if (e.kind === "angular") { a0 = ang(e.c, e.p1); a1 = ang(e.c, e.p2); if (!angleIn(ang(e.c, e.off), a0, a1)) [a0, a1] = [a1, a0]; } else r = Math.max(r, e.r + T * 0.5);
    const s = span(a0, a1), value = e.kind === "angular" ? deg(s) : e.r * s;
    const L = e.kind === "angular" ? label(e, "", value, "°", e.prec ?? 1) : label(e, "⌒", value), tight = r * s < 2.6 * A, tail = (2 * A) / r;
    out.arcs.push({ c: e.c, r, a0, a1 });
    if (tight) out.arcs.push({ c: e.c, r, a0: a0 - tail, a1: a0 }, { c: e.c, r, a0: a1, a1: a1 + tail });
    // extension lines from the measured feature out to the arc
    [[a0, e.kind === "angular" ? (dist(polar(e.c, 1, a0), polar(e.c, 1, ang(e.c, e.p1))) < 1e-6 ? e.p1 : e.p2) : null], [a1, e.kind === "angular" ? (dist(polar(e.c, 1, a1), polar(e.c, 1, ang(e.c, e.p2))) < 1e-6 ? e.p2 : e.p1) : null]].forEach(([a, p]) => {
      const f = p ? dist(e.c, p) : e.r;
      if (r > f + T * 0.25) out.lines.push([polar(e.c, f + T * 0.25, a), polar(e.c, r + T * 0.8, a)]);
    });
    const tan = (a) => perp([Math.cos(a), Math.sin(a)]), k = tight ? -1 : 1;
    arrow(polar(e.c, r, a0), mul(tan(a0), -k)); arrow(polar(e.c, r, a1), mul(tan(a1), k));
    const am = a0 + s / 2, rot = readable(am - Math.PI / 2), up = dot(perp([Math.cos(rot), Math.sin(rot)]), [Math.cos(am), Math.sin(am)]) > 0;
    place(polar(e.c, r + gap + (up ? 0 : L.h * T), am), rot, L, value);
  }
  if (e.brk) for (const p of e.brk) out.lines = out.lines.flatMap((l) => (l.length === 2 ? gapAt(l, p, T * 0.75) : [l]));
  return arrowheads(out, e.arrow, T);
}

export function leaderGeom(ent) {
  const e = eff(ent), T = e.th || 2.5, out = { lines: [e.pts], arrows: [], arcs: [], texts: [] }, n = e.pts.length;
  if (n > 1) out.arrows.push({ p: e.pts[0], dir: norm(sub(e.pts[0], e.pts[1])) });
  if (e.text) {
    const last = e.pts[n - 1], s = n > 1 && last[0] < e.pts[n - 2][0] - 1e-9 ? -1 : 1, rows = String(e.text).split("\n"), w = textWidth(e.text, T);
    if (e.land !== false) out.lines.push([last, add(last, [s * (w + T * 0.6), 0])]);
    const x = s > 0 ? last[0] + T * 0.3 : last[0] - T * 0.3 - w;
    rows.forEach((r, i) => r && out.texts.push({ p: [x, last[1] + T * 0.4 + (rows.length - 1 - i) * T * 1.4], s: r, h: T, rot: 0 }));
  }
  return arrowheads(out, e.arrow, T);
}
