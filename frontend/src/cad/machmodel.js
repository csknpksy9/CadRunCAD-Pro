// Machine elements as ordinary features of the model tree, so that every size can be changed by hand afterwards.
// Shafts, keys, bearings and gears lie along X, bolts and springs along Z; at = [x, y, z] is where the element starts.
import { keyFor, KEY_LENGTHS } from "./machtables";

const PI = Math.PI, rad = (a) => (a * PI) / 180, deg = (a) => (a * 180) / PI, inv = (a) => Math.tan(a) - a;
export const at2 = (r, a, c = [0, 0]) => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
export const line = (id, p1, p2) => ({ id, type: "line", layer: "0", color: "BYLAYER", p1, p2 });
export const arc = (id, c, r, a0, a1) => ({ id, type: "arc", layer: "0", color: "BYLAYER", c, r, a0, a1 });
export const circle = (id, c, r) => ({ id, type: "circle", layer: "0", color: "BYLAYER", c, r });
export const axis = (y, x0, x1) => ({ id: "ax", type: "line", layer: "Konstrüksiyon", color: "BYLAYER", p1: [x0, y], p2: [x1, y] });
// A closed outline through its corners; equal neighbours are left out. ids follow the corners, so they stay when sizes change
export const outline = (P, k = "p") => { const L = P.filter((q, i) => Math.hypot(...q.p.map((v, j) => v - P[(i + 1) % P.length].p[j])) > 1e-7 || q.arc); return L.map((q, i) => (q.arc ? arc(`${k}${q.id}`, ...q.arc) : line(`${k}${q.id}`, q.p, L[(i + 1) % L.length].p))); };
export const corners = (P) => P.map((p, i) => ({ id: i, p }));

// Collects features by role; ref(role) is their id in the document
export const maker = (ref) => {
  const L = [];
  return {
    L,
    sketch: (role, name, plane, ents) => { L.push({ role, type: "sketch", name, params: { plane, ents: ents.map((e) => ({ ...e, id: `${ref(role)}${e.id}` })) } }); return ref(role); },
    add: (role, type, name, params) => { L.push({ role, type, name, params }); return ref(role); },
  };
};

// ---------- shaft ----------
export const keySeat = (s) => { const k = keyFor(s.d), room = s.L - Math.max(4, s.r + 2) - 2, L = k && [...KEY_LENGTHS].reverse().find((q) => q <= room && q >= 2 * k.b); return L ? { ...k, L } : null; };
// What the rounded corners leave free on a step: [radius at its left, at its right, middle of the flat part from its left end]
export function flatOf(S, i) {
  const s = S[i], a = S[i - 1], b = S[i + 1], rr = b && b.d > s.d ? Math.min(s.r, ((b.d - s.d) / 2) * 0.98, s.L / 2) : 0, rl = a && a.d > s.d ? Math.min(a.r, ((a.d - s.d) / 2) * 0.98, s.L / 2) : 0;
  return [rl, rr, rl + (s.L - rl - rr) / 2];
}
function shaftModel(v, _, [x, y, z], ref) {
  const m = maker(ref), S = v.seg, L = S.reduce((s, q) => s + q.L, 0), P = [{ id: "e0", p: [x, y] }], R = S.map((s) => s.d / 2), warn = [], keys = [];
  const cham = (r) => Math.min(1, r * 0.1);
  let at = x;
  S.forEach((s, i) => {
    const r = R[i], end = at + s.L, b = S[i + 1], [rl, rr, mid] = flatOf(S, i);
    if (!i) P.push({ id: "c0", p: [at, y + r - cham(r)] }, { id: `d${i}`, p: [at + cham(r), y + r] });
    else if (rl > 0) P.push({ id: `f${i}`, p: [at, y + r + rl], arc: [[at + rl, y + r + rl], rl, PI, 1.5 * PI] }, { id: `d${i}`, p: [at + rl, y + r] });
    else P.push({ id: `d${i}`, p: [at, y + r] });
    if (!b) P.push({ id: "c1", p: [end - cham(r), y + r] }, { id: "e1", p: [end, y + r - cham(r)] });
    else if (rr > 0) P.push({ id: `g${i}`, p: [end - rr, y + r], arc: [[end - rr, y + r + rr], rr, 1.5 * PI, 2 * PI] }, { id: `h${i}`, p: [end, y + r + rr] });
    else P.push({ id: `h${i}`, p: [end, y + r] });
    if (s.key) { const k = keySeat(s); if (k) keys.push([i, k, at + mid, r]); else warn.push(`${i + 1}. kademeye kama yuvası sığmıyor`); }
    at = end;
  });
  P.push({ id: "e2", p: [x + L, y] });
  const sk = m.sketch("prof", "Mil kesiti", { std: "XY", d: z }, [...outline(P), axis(y, x - 5, x + L + 5)]), body = m.add("body", "revolve", "Mil", { sketch: sk, angle: 360, op: "new" });
  keys.forEach(([i, k, c, r]) => slot(m, i, k, c, y, z + r - k.t1, body, k.t1 + 1));
  return { L: m.L, warn, seats: S.map((s, i) => ({ curve: `${ref("prof")}pd${i}`, body: ref("body"), d: s.d, code: String(s.fit || "").trim() })).filter((s) => s.code) };
}
export const slotEnts = (k, c, y) => { const h = k.b / 2, l = k.L / 2 - h; return [line("s0", [c - l, y - h], [c + l, y - h]), arc("s1", [c + l, y], h, -PI / 2, PI / 2), line("s2", [c + l, y + h], [c - l, y + h]), arc("s3", [c - l, y], h, PI / 2, 1.5 * PI)]; };
export function slot(m, i, k, c, y, floor, target, h) { m.add(`key${i}`, "extrude", "Kama yuvası", { sketch: m.sketch(`keysk${i}`, "Kama yuvası taslağı", { std: "XY", d: floor }, slotEnts(k, c, y)), op: "cut", h, flip: 1, target }); }

// ---------- key and hub ----------
function keyModel(v, r, [x, y, z], ref) {
  const m = maker(ref), k = r.out, h = k.b / 2, c = x + k.L / 2;
  const flat = [[x, y - h], [x + k.L, y - h], [x + k.L, y + h], [x, y + h]];
  m.add("body", "extrude", `Kama ${k.b}×${k.h}×${k.L}`, { sketch: m.sketch("sk", "Kama taslağı", { std: "XY", d: z + v.d / 2 - k.t1 }, v.form === "A" ? slotEnts(k, c, y) : outline(corners(flat))), op: "new", h: k.h });
  return { L: m.L, warn: [] };
}

// ---------- bearing ----------
export const ballsOf = (b) => { const Dw = +(0.3 * (b.D - b.d)).toFixed(2), dm = (b.D + b.d) / 2; return { Dw, dm, Z: Math.max(6, Math.round((0.6 * PI * dm) / Dw)) }; };
function bearingModel(_, r, [x, y, z], ref) {
  const m = maker(ref), b = r.out, { Dw, dm, Z } = ballsOf(b), B = b.B, c = x + B / 2, rg = 0.52 * Dw, t = Math.min(1, B / 12, (b.D - b.d) / 40), w = (h) => Math.acos(h / rg);
  const ring = (role, name, bore, shoulder, dir) => { // dir 1: inner ring, the groove opens outwards
    const cy = dm / 2 + dir * (rg - Dw / 2), a = w(Math.abs(cy - shoulder)), g = rg * Math.sin(a), q = PI / 2;
    const P = [{ id: "a", p: [x, y + bore + dir * t] }, { id: "b", p: [x + t, y + bore] }, { id: "bore", p: [x + t, y + bore] }, { id: "c", p: [x + B - t, y + bore] }, { id: "d", p: [x + B, y + bore + dir * t] }, { id: "e", p: [x + B, y + shoulder] }, { id: "groove", p: [c + g, y + shoulder], arc: dir > 0 ? [[c, y + cy], rg, 3 * q - a, 3 * q + a] : [[c, y + cy], rg, q - a, q + a] }, { id: "f", p: [c - g, y + shoulder] }, { id: "g", p: [x, y + shoulder] }];
    return m.add(role, "revolve", name, { sketch: m.sketch(`${role}sk`, `${name} kesiti`, { std: "XY", d: z }, [...outline(P), axis(y, x - 2, x + B + 2)]), angle: 360, op: "new" });
  };
  ring("inner", `${b.name} iç bilezik`, b.d / 2, dm / 2 - Dw / 2 + 0.26 * Dw, 1);
  ring("outer", `${b.name} dış bilezik`, b.D / 2, dm / 2 + Dw / 2 - 0.26 * Dw, -1);
  // half a ball turned about X, so that no other feature is needed for its place
  const ball = m.add("ball", "revolve", `${b.name} bilya`, { sketch: m.sketch("ballsk", "Bilya kesiti", { std: "XY", d: z }, [arc("b0", [c, y + dm / 2], Dw / 2, 0, PI), line("b1", [c - Dw / 2, y + dm / 2], [c + Dw / 2, y + dm / 2]), { ...axis(y + dm / 2, c - Dw, c + Dw) }]), angle: 360, op: "new" });
  const ax = m.sketch("axsk", "Rulman ekseni", { std: "XY", d: z }, [axis(y, x - 2, x + B + 2)]);
  m.add("balls", "circular", `${b.name} bilyalar`, { feats: [ball], axis: { sketch: ax, line: `${ax}ax` }, count: Z });
  return { L: m.L, warn: [], seats: [{ curve: `${ref("innersk")}pbore`, body: ref("inner"), d: b.d, code: "" }] };
}

// ---------- bolt with its nut ----------
export const boltLength = (b) => { const need = b.lk + b.m + 2 * b.P, step = need > 70 ? 10 : 5; return Math.ceil(need / step - 1e-9) * step; };
function boltModel(_, r, [x, y, z], ref) {
  const m = maker(ref), b = r.out, l = boltLength(b), hex = Array.from({ length: 6 }, (_q, i) => at2(b.s / Math.sqrt(3), (i * PI) / 3, [x, y]));
  const head = m.add("head", "extrude", `Cıvata ${b.name}×${l} ${b.cls}`, { sketch: m.sketch("headsk", "Cıvata başı", { std: "XY", d: z }, outline(corners(hex))), op: "new", h: b.k });
  m.add("shank", "extrude", "Cıvata gövdesi", { sketch: m.sketch("shanksk", "Cıvata gövdesi taslağı", { std: "XY", d: z }, [circle("c", [x, y], b.d / 2)]), op: "add", h: l, flip: 1, target: head });
  m.add("nut", "extrude", `Somun ${b.name}`, { sketch: m.sketch("nutsk", "Somun taslağı", { std: "XY", d: z - b.lk }, [...outline(corners(hex)), circle("c", [x, y], b.d / 2 + 0.02)]), op: "new", h: b.m, flip: 1 });
  return { L: m.L, warn: [] };
}

// ---------- gears ----------
// One closed outline of involute teeth; turn: angle of the first tooth, play: how much each tooth is thinned (mm at the pitch circle)
export function gearOutline({ z, x, d, db, da, df, at, m, turn = 0, c = [0, 0], play = 0 }) {
  const rb = db / 2, ra = da / 2, rf = df / 2, half = (PI / 2 + 2 * x * Math.tan(rad(20))) / z - play / d, base = half + inv(at), psi = (r) => base - inv(Math.acos(Math.min(1, rb / r))), step = (2 * PI) / z, E = [];
  let q = Math.min(0.3 * m, (ra - rf) / 3), low; // rounding of the root, tangent to the root circle and to the flank
  for (let i = 0; i < 40; i++, q *= 0.85) {
    const C = rf + q, far = C * C - rb * rb, t = far > q * q ? Math.sqrt(far) - q : 0;
    low = t > 0 ? { q, C, a: base - t / rb + Math.atan((t + q) / rb), start: Math.hypot(rb, t), to: PI / 2 - (base - t / rb), line: null } : { q, C, a: base + Math.asin(q / C), start: rb, to: PI / 2 - base, line: Math.sqrt(C * C - q * q) };
    if (step - 2 * low.a > 0.02 * step) break;
  }
  const tip = psi(ra), roll = (r) => Math.sqrt(Math.max(0, (r / rb) ** 2 - 1)), g0 = roll(low.start), g1 = roll(ra), R = Array.from({ length: 7 }, (_, i) => (i ? rb * Math.hypot(1, g0 + ((g1 - g0) * i) / 6) : low.start));
  for (let i = 0; i < z; i++) {
    const a = turn + i * step, side = (s) => {
      const p = (r, w) => at2(r, a + s * w, c), n = s < 0 ? "a" : "b", mid = at2(low.C, a + s * low.a, c);
      E.push(s < 0 ? arc(`r${n}${i}`, mid, low.q, a + low.to, a + PI - low.a) : arc(`r${n}${i}`, mid, low.q, a - PI + low.a, a - low.to));
      if (low.line && low.start - low.line > 1e-6) E.push(line(`l${n}${i}`, p(low.line, base), p(low.start, base)));
      E.push({ id: `f${n}${i}`, type: "spline", layer: "0", color: "BYLAYER", pts: R.map((r) => p(r, psi(r))) });
    };
    side(-1);
    E.push(arc(`t${i}`, c, ra, a - tip, a + tip));
    side(1);
    E.push(arc(`g${i}`, c, rf, a + low.a, a + step - low.a));
  }
  return { E, tip: 2 * tip * ra };
}
function gearModel(v, r, [x, y, z], ref) {
  const m = maker(ref), g = r.out, warn = [], play = 0.03 * g.m;
  [0, 1].forEach((i) => {
    const c = [y + (i ? g.a : 0), z], n = i ? "Çark" : "Pinyon", turn = i ? PI + PI / g.z[1] : 0; // a tooth of the pinion meets a gap of the wheel
    const { E, tip } = gearOutline({ z: g.z[i], x: g.x[i], d: g.d[i], db: g.db[i], da: g.da[i], df: g.df[i], at: g.at, m: g.m, turn, c, play });
    if (!(tip > 0.2 * g.m)) warn.push(`${n} dişlerinin ucu sivri; profil kaydırmasını küçültün`);
    if (!(tip > 0)) throw new Error(`${n} dişlerinin ucu sivriliyor; bu profil kaydırmasıyla dişli çizilemez`);
    const tw = v.be ? { twist: +(deg((g.b * Math.tan(g.B)) / (g.d[i] / 2)) * (i ? -1 : 1)).toFixed(6), tu: c[0], tv: c[1] } : {};
    const body = m.add(`g${i}`, "extrude", `${n} m${g.m} z${g.z[i]}`, { sketch: m.sketch(`gsk${i}`, `${n} diş profili`, { std: "YZ", d: x }, E), op: "new", h: g.b, ...tw }), D = g.bores[i];
    if (!(D > 0)) return;
    if (D >= g.df[i] - g.m) return warn.push(`${n} deliği dişlere sığmıyor, açılmadı`);
    const k = keyFor(D), roomy = k && D + 2 * k.t2 < g.df[i] - g.m, R = D / 2;
    if (k && !roomy) warn.push(`${n} göbeğine kama kanalı sığmıyor; yalnız delik açıldı`);
    const h = roomy ? k.b / 2 : 0, w = Math.asin(h / R), top = R + (k?.t2 || 0), e = R * Math.cos(w);
    const hole = roomy ? [arc("h0", c, R, PI / 2 + w, 2.5 * PI - w), line("h1", [c[0] + h, c[1] + e], [c[0] + h, c[1] + top]), line("h2", [c[0] + h, c[1] + top], [c[0] - h, c[1] + top]), line("h3", [c[0] - h, c[1] + top], [c[0] - h, c[1] + e])] : [circle("h0", c, R)];
    m.add(`b${i}`, "extrude", `${n} göbek deliği`, { sketch: m.sketch(`bsk${i}`, `${n} göbek taslağı`, { std: "YZ", d: x }, hole), op: "cut", h: g.b, flip: 1, target: body });
  });
  return { L: m.L, warn, seats: [0, 1].filter((i) => m.L.some((f) => f.role === `b${i}`)).map((i) => ({ curve: `${ref(`bsk${i}`)}h0`, body: ref(`g${i}`), d: g.bores[i], code: "" })) };
}

// ---------- springs: a rod along a curve ----------
const coil = (R, a, h, [x, y, z]) => [x + R * Math.cos(a), y + R * Math.sin(a), z + h];
const PER = 10; // points in a turn
function wireModel(m, name, P, d, ref, frenet = 1) { m.add("path", "path3d", `${name} ekseni`, { pts: P.map((p) => p.map((q) => +q.toFixed(6))), kind: "spline" }); return m.add("body", "sweep", name, { round: 1, d, wall: 0, op: "new", path: ref("path"), frenet }); }
// [angle, height of the middle of the wire]: closed ends of one turn each, the pitch grows smoothly to that of the working coils
export function springHeights({ d, n, nt, L0 }) {
  const total = L0 - d, end = (nt - n) / 2, N = Math.round(nt * PER), k = 8, w = 0.35, ease = (t) => { const u = Math.min(1, Math.max(0, (t - end + w) / (2 * w))); return u * u * (3 - 2 * u); }, share = (t) => Math.min(ease(t), ease(nt - t)), h = nt / (N * k), S = [0];
  for (let i = 0; i < N * k; i++) S.push(S[i] + share((i + 0.5) * h) * h); // turns that count as working ones up to here
  const shut = 1.01 * d, p = shut + (total - nt * shut) / S[S.length - 1];
  return Array.from({ length: N + 1 }, (_, i) => { const t = (i / N) * nt; return [t * 2 * PI, t * shut + S[i * k] * (p - shut)]; });
}
function springModel(v, r, [x, y, z], ref) {
  const m = maker(ref), s = r.out, R = s.D / 2, ground = v.ends === "ground", cut = ground ? s.d / 4 : 0;
  // the ground faces take a quarter of the wire off each end, so the wire starts that much outside of L0
  const H = springHeights({ ...s, L0: s.L0 + 2 * cut }), body = wireModel(m, `Basma yayı ${s.d}×${s.D}×${s.L0}`, H.map(([a, h]) => coil(R, a, h + s.d / 2 - cut, [x, y, z])), s.d, ref);
  if (ground) [0, 1].forEach((i) => m.add(`end${i}`, "extrude", "Uç taşlama", { sketch: m.sketch(`endsk${i}`, "Uç taşlama taslağı", { std: "XY", d: z + (i ? s.L0 : 0) }, [circle("c", [x, y], s.D)]), op: "cut", h: s.d, ...(i ? { flip: 1 } : {}), target: body }));
  return { L: m.L, warn: [] };
}
function tensionModel(v, r, at, ref) {
  const m = maker(ref), { d, D, n } = r.out, R = D / 2, p = d * 1.01, N = Math.round(n * PER), body = [], z0 = v.LH + d, Rv = Math.min(R, v.LH / 2);
  for (let i = 0; i <= N; i++) body.push(coil(R, (i / PER) * 2 * PI, z0 + (i / PER) * p, at));
  // full loops: the wire leaves the last coil, crosses to the middle and turns once in a plane through the axis
  const end = (n - Math.floor(n + 1e-9)) * 2 * PI, h = n * p, rise = v.LH - 2 * Rv;
  const hook = (a, dir, base) => Array.from({ length: 13 }, (_, i) => { const t = -PI / 2 + PI * 0.18 + (i / 12) * PI * 1.6, u = R * Math.cos(t), w = d / 2 + rise + Rv * (1 + Math.sin(t)), tilt = a + dir * 0.6; return [at[0] + u * Math.cos(tilt), at[1] + u * Math.sin(tilt), base + dir * w]; });
  wireModel(m, `Çekme yayı ${d}×${D}`, [...hook(0, -1, at[2] + z0).reverse(), ...body, ...hook(end, 1, at[2] + z0 + h)], d, ref);
  return { L: m.L, warn: [] };
}
function torsionModel(_, r, at, ref) {
  const m = maker(ref), { d, D, n } = r.out, R = D / 2, p = d * 1.03, N = Math.round(n * PER), P = [], leg = 1.5 * D, a1 = n * 2 * PI;
  for (let i = 8; i > 0; i--) P.push([at[0] + R, at[1] - (leg * i) / 8, at[2] + d / 2]);
  for (let i = 0; i <= N; i++) P.push(coil(R, (i / N) * a1, d / 2 + (i / N) * n * p, at));
  for (let i = 1; i <= 8; i++) P.push([at[0] + R * Math.cos(a1) - ((leg * i) / 8) * Math.sin(a1), at[1] + R * Math.sin(a1) + ((leg * i) / 8) * Math.cos(a1), at[2] + d / 2 + n * p]);
  wireModel(m, `Burulma yayı ${d}×${D}`, P, d, ref, 0); // its straight legs have no curvature to follow
  return { L: m.L, warn: [] };
}

export const MODELS = { shaft: shaftModel, key: keyModel, bearing: bearingModel, bolt: boltModel, gear: gearModel, spring: springModel, tension: tensionModel, torsion: torsionModel };
// The features of an element: { L: [{ role, type, name, params }], warn, seats: [{ curve, body, d, code }] }
export const modelOf = (kind, v, r, at, ref) => MODELS[kind](v, r, at, ref);
