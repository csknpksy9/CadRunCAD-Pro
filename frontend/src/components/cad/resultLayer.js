// What the analyses add to the 3D view: coloured results on the moved shape, a cut through them, and the signs of supports and loads.
import * as THREE from "three";
import { FIELDS, LOW_IS_BAD, autoScale, dispOf, f32, follows, part, ramp, reach, scaleOf, shown, u32, valuesOfField } from "@/cad/results";
import { STD_FRAMES, fromFrame } from "@/cad/solid";
import { sketchOf } from "@/cad/spaces";
import { heldBy, loadFits } from "@/cad/studies";

const TWO_SIDED = new Set(["s1", "s2", "s3", "sx", "sy", "sz", "sxy", "syz", "sxz", "ux", "uy", "uz", "temp"]);
const GREY = [122, 134, 152];
// n colours in the first row, grey for "no value" in the second
function colours(name, n, turned) {
  const data = new Uint8Array(n * 2 * 4);
  ramp(name, n, turned).forEach((c, i) => data.set([...c, 255], i * 4));
  for (let i = 0; i < n; i++) data.set([...GREY, 255], (n + i) * 4);
  const t = new THREE.DataTexture(data, n, 2);
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
}
export function tag(text, color, back) {
  const c = document.createElement("canvas"), x = c.getContext("2d"), font = '600 30px "IBM Plex Sans", sans-serif';
  x.font = font;
  c.width = Math.ceil(x.measureText(text).width) + 24; c.height = 44;
  x.fillStyle = back; x.beginPath(); x.roundRect(0, 0, c.width, 44, 8); x.fill();
  x.font = font; x.fillStyle = color; x.fillText(text, 12, 33);
  const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), sizeAttenuation: false, depthTest: false, transparent: true }));
  m.scale.set((c.width / 44) * 0.024, 0.024, 1); m.center.set(0.5, -0.45); m.renderOrder = 20;
  return m;
}

export function resultLayer() {
  const group = new THREE.Group(), plane = { value: new THREE.Vector4(0, 0, 0, 0) };
  let now = null; // { got, r, u, scale, pos, geo, mesh, cap, tags, colour }
  // The cut is made where the points were before they moved, so that it fits the coloured face of the cut
  const clipped = (m) => {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uCut = plane;
      sh.vertexShader = `attribute vec3 base; uniform vec4 uCut; varying float vSide;\n${sh.vertexShader}`.replace("#include <begin_vertex>", "#include <begin_vertex>\nvSide = dot(base, uCut.xyz) - uCut.w;");
      sh.fragmentShader = `varying float vSide;\n${sh.fragmentShader}`.replace("void main() {", "void main() {\nif (vSide > 0.0) discard;");
    };
    return m;
  };
  const skin = (map) => new THREE.MeshStandardMaterial({ map, color: 0xb4b4b4, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.38, roughness: 1, metalness: 0, flatShading: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const drop = () => {
    group.traverse((q) => { q.geometry?.dispose(); if (q.material) { q.material.map?.dispose(); q.material.dispose(); } });
    group.clear(); now = null;
  };
  // Texture coordinates from the values
  const paintUv = (uv, values, sc, n) => {
    for (let i = 0; i < n; i++) {
      const v = values ? values[i] : NaN;
      if (Number.isNaN(v)) { uv[2 * i] = 0.5; uv[2 * i + 1] = 0.75; } else { uv[2 * i] = Math.max(0.0005, Math.min(0.9995, part(v, sc))); uv[2 * i + 1] = 0.25; }
    }
  };
  const move = (k) => {
    if (!now) return;
    const { r, u, scale, pos, geo, cap } = now, f = scale * k, P = pos.array;
    if (u && f) for (let i = 0; i < P.length; i++) P[i] = r.pos[i] + f * u[i]; else P.set(r.pos);
    pos.needsUpdate = true;
    geo.boundingSphere = null;
    if (cap?.disp) { const C = cap.pos.array; for (let i = 0; i < C.length; i++) C[i] = cap.base[i] + f * cap.disp[i]; cap.pos.needsUpdate = true; }
    for (const t of now.tags) t.position.set(P[3 * t.userData.node], P[3 * t.userData.node + 1], P[3 * t.userData.node + 2]);
    now.k = k;
  };
  const build = (sim) => {
    drop();
    const v = sim.view, got = v && sim.results[v.id];
    if (!got) return;
    const { r } = got, n = r.nodes, u = dispOf(r, v.frame), values = v.key ? valuesOfField(r, v.key, v.frame) : null, sc = v.key ? scaleOf(r, v.key, v.frame, v) : { lo: 0, hi: 1 }, scale = v.scale ?? autoScale(r, v.frame);
    const pos = new THREE.BufferAttribute(new Float32Array(r.pos), 3), base = new THREE.BufferAttribute(r.pos, 3), uv = new THREE.BufferAttribute(new Float32Array(2 * n), 2), map = colours(v.ramp, v.bands || 256, LOW_IS_BAD.has(v.key));
    paintUv(uv.array, values, sc, n);
    const geometry = (index) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", pos); g.setAttribute("base", base); g.setIndex(new THREE.BufferAttribute(index, 1)); return g; };
    const geo = geometry(r.tri); geo.setAttribute("uv", uv);
    const mesh = new THREE.Mesh(geo, clipped(skin(map)));
    group.add(mesh);
    if (v.mesh) group.add(new THREE.LineSegments(geometry(r.rim), clipped(new THREE.LineBasicMaterial({ color: 0x0b0d10, transparent: true, opacity: 0.45 }))));
    group.add(new THREE.LineSegments(geometry(r.lines), clipped(new THREE.LineBasicMaterial({ color: 0x0b0d10 }))));
    if (u && scale) { const g = new THREE.BufferGeometry(); g.setAttribute("position", base); g.setAttribute("base", base); g.setIndex(new THREE.BufferAttribute(r.lines, 1)); group.add(new THREE.LineSegments(g, clipped(new THREE.LineBasicMaterial({ color: 0x8c97a7, transparent: true, opacity: 0.45 })))); }
    now = { got, r, u, scale, pos, geo, mesh, tags: [], sc, v, k: 1 };
    if (values) {
      const e = reach(values), add = (node, text, color, back) => { const t = tag(text, color, back); t.userData.node = node; now.tags.push(t); group.add(t); };
      if (v.ends && !["modal", "buckling"].includes(r.type) && e.hi > e.lo) {
        const low = LOW_IS_BAD.has(v.key); // only the end that matters is named, both where the sign means something
        if (!low) add(e.i1, `en çok ${shown(v.key, e.hi)}`, "#ffffff", "#a80f14dd");
        if (low || TWO_SIDED.has(v.key)) add(e.i0, `en az ${shown(v.key, e.lo)}`, "#ffffff", low ? "#a80f14dd" : "#2438b8dd");
      }
      for (const node of sim.probes) add(node, `${shown(v.key, values[node])} ${FIELDS[v.key][1]}`.trim(), "#0b0d10", "#ffd60aee");
    }
    capped(sim.cut);
    move(1);
  };
  const capped = (cut) => {
    if (!now) return;
    if (now.cap) { group.remove(now.cap.mesh); now.cap.mesh.geometry.dispose(); now.cap.mesh.material.dispose(); now.cap = null; }
    if (!cut || cut.key !== now.v.key) return;
    const q = cut.raw, base = f32(q.pos), disp = q.disp ? f32(q.disp) : null, val = q.val ? f32(q.val) : disp && now.v.key ? valuesOfField({ frames: [], disp, fields: {} }, now.v.key) : null, uv = new Float32Array(2 * q.nodes), g = new THREE.BufferGeometry(), pos = new THREE.BufferAttribute(new Float32Array(base), 3);
    paintUv(uv, val, now.sc, q.nodes);
    g.setAttribute("position", pos); g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(u32(q.tri), 1));
    const mesh = new THREE.Mesh(g, skin(now.mesh.material.map));
    mesh.frustumCulled = false;
    now.cap = { mesh, pos, base, disp };
    group.add(mesh);
    move(now.k);
  };
  const section = (q) => {
    if (!q) return plane.value.set(0, 0, 0, 0);
    const k = q.flip ? -1 : 1, n = q.F.n.map((v) => v * k), at = fromFrame(q.F, 0, 0, q.d);
    return plane.value.set(...n, n[0] * at[0] + n[1] * at[1] + n[2] * at[2]);
  };
  // The node nearest to where the ray meets the shape
  const hit = (ray) => {
    if (!now) return null;
    const c = plane.value;
    for (const h of ray.intersectObject(now.mesh, false)) {
      const P = now.r.pos, N = [h.face.a, h.face.b, h.face.c], A = now.pos.array;
      if (N.every((i) => P[3 * i] * c.x + P[3 * i + 1] * c.y + P[3 * i + 2] * c.z - c.w > 0)) continue;
      return N.sort((a, b) => h.point.distanceToSquared(new THREE.Vector3(A[3 * a], A[3 * a + 1], A[3 * a + 2])) - h.point.distanceToSquared(new THREE.Vector3(A[3 * b], A[3 * b + 1], A[3 * b + 2])))[0];
    }
    return null;
  };
  const tick = (ms) => {
    if (!now?.v.anim) return null;
    const s = ms / 1000;
    if (follows(now.r)) return Math.floor(s * 6) % now.r.frames.length;
    if (now.r.type === "thermal") return null;
    move(["modal", "buckling", "harmonic"].includes(now.r.type) ? Math.sin(s * 4) : (1 - Math.cos(s * 3)) / 2);
    return null;
  };
  return { group, build, capped, section, hit, tick, drop, rest: () => now && move(1) };
}

// ---------- signs of supports and loads ----------
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
// Where a reference points, in the model as it is now
export function dirOf(ref, s) {
  if (!ref) return null;
  if (ref.axis) return ["X", "Y", "Z"].map((k) => (k === ref.axis ? 1 : 0));
  if (ref.std) return STD_FRAMES[ref.std].n;
  if (ref.plane) return s.frames[ref.plane]?.n || null;
  if (ref.line) { const F = s.frames[ref.sketch], e = sketchOf(s.doc, ref.sketch)?.params.ents?.find((q) => q.id === ref.line); if (!F || !e) return null; const a = e.p1 || e.p, b = e.p2 || [a[0] + e.dir[0], a[1] + e.dir[1]], A = fromFrame(F, ...a), B = fromFrame(F, ...b); return unit(B.map((v, i) => v - A[i])); }
  for (const b of s.bodies) {
    if (ref.f) { const f = b.faces?.find((q) => q.f === ref.f && (ref.n == null || q.n !== ref.n || q.i === ref.i)); if (f) return f.fr?.n || f.ax?.n || null; }
    if (ref.e) { const g = b.edgeGroups?.find((q) => q.e[0] === ref.e[0] && q.e[1] === ref.e[1] && (q.n !== ref.n || q.i === ref.i)); if (g) return g.ax?.n || null; }
  }
  return null;
}
const frac = (x) => x - Math.floor(x);
// Points spread over a face or an edge: [{ p, n }]
export function spots(ref, bodies, count) {
  const out = [];
  for (const b of bodies) {
    if (ref.f) for (const f of b.faces || []) if (f.f === ref.f && (ref.n == null || ref.n !== f.n || f.i === ref.i)) {
      const P = (i) => b.positions.slice(3 * i, 3 * i + 3), T = [];
      let sum = 0;
      for (let k = f.s; k < f.s + f.c; k += 3) { const [a, q, c] = [0, 1, 2].map((j) => P(b.indices[k + j])), e = q.map((v, i) => v - a[i]), g = c.map((v, i) => v - a[i]), N = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]]; sum += Math.hypot(...N); T.push({ a, e, g, k, sum }); }
      for (let i = 0, t = 0; i < count && T.length; i++) {
        while (t < T.length - 1 && T[t].sum < ((i + 0.5) / count) * sum) t++;
        let x = frac(0.5 + i * 0.7549), y = frac(0.5 + i * 0.5698);
        if (x + y > 1) { x = 1 - x; y = 1 - y; }
        const { a, e, g, k } = T[t], m = b.indices[k];
        out.push({ p: a.map((v, j) => v + x * e[j] + y * g[j]), n: unit(b.normals.slice(3 * m, 3 * m + 3)) });
      }
    }
    if (ref.e) for (const q of b.edgeGroups || []) if (q.e[0] === ref.e[0] && q.e[1] === ref.e[1] && (ref.n !== q.n || q.i === ref.i)) for (let i = 0; i < Math.min(5, count); i++) { const x = ((i + 0.5) / Math.min(5, count)) * q.c, k = (q.s + Math.floor(x)) * 6, t = frac(x), E = b.edges; out.push({ p: [0, 1, 2].map((j) => E[k + j] * (1 - t) + E[k + 3 + j] * t), n: [0, 0, 1] }); }
  }
  return out;
}
export const SIGN = { fixtures: 0x30d158, loads: 0xff5fa2, heat: 0xff9f0a, pairs: 0xb98cff };
export function drawSigns(group, s, study, size) {
  const V = (a) => new THREE.Vector3(...a), up = new THREE.Vector3(0, 1, 0), all = [["fixtures", study.fixtures], ["loads", study.loads], ["pairs", study.pairs]];
  for (const [list, L] of all) for (const it of L) {
    if (it.skip || (list === "fixtures" && !heldBy(study.type)) || (list === "loads" && !loadFits(study.type, it.kind))) continue;
    const on = s.sim.item?.id === it.id, hot = ["tfix", "conv", "glow", "flux", "power"].includes(it.kind), mat = new THREE.MeshBasicMaterial({ color: hot ? SIGN.heat : SIGN[list], transparent: true, opacity: on ? 1 : 0.8 }), line = new THREE.LineBasicMaterial({ color: mat.color });
    const cone = (p, d, h, w = 0.32) => { const m = new THREE.Mesh(new THREE.ConeGeometry(h * w, h, 12), mat); m.quaternion.setFromUnitVectors(up, d); m.position.copy(p).addScaledVector(d, -h / 2); group.add(m); }; // its tip at p, pointing along d
    const arrow = (p, d, l) => { cone(p, d, l * 0.32, 0.3); group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([p.clone().addScaledVector(d, -l), p.clone().addScaledVector(d, -l * 0.3)]), line)); };
    const refs = it.refs || [], per = Math.max(1, Math.min(9, Math.ceil(24 / Math.max(1, refs.length)))), P = refs.slice(0, 40).flatMap((r) => spots(r, s.bodies, per)), k = it.flip ? -1 : 1, D = dirOf(it.dir || it.axis, s), d = D && V(D).multiplyScalar(k);
    if (list === "loads" && ["gravity", "spin"].includes(it.kind)) { const B = s.bodies.map((b) => b.cog).filter(Boolean), c = B.length ? V([0, 1, 2].map((i) => B.reduce((q, b) => q + b[i], 0) / B.length)) : V([0, 0, 0]); if (d) arrow(c, d, size * 2.2); continue; }
    if (it.kind === "remote") { const p = V(["px", "py", "pz"].map((q) => +it[q] || 0)), f = V(["fx", "fy", "fz"].map((q) => +it[q] || 0)); for (const q of P.slice(0, 8)) group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([p, V(q.p)]), line)); if (f.length()) arrow(p.clone().addScaledVector(f.normalize(), size * 1.5), f, size * 1.5); continue; }
    for (const { p, n } of P) {
      const at = V(p), N = V(n);
      if (list === "fixtures") cone(at, N.clone().negate(), size * 0.42, it.kind === "fixed" ? 0.55 : 0.3);
      else if (list === "pairs") { const m = new THREE.Mesh(new THREE.OctahedronGeometry(size * 0.14), mat); m.position.copy(at); group.add(m); } else if (it.kind === "torque") {
        const ax = d || V(dirOf(refs[0], s) || [0, 0, 1]).multiplyScalar(k), t = ax.clone().cross(N);
        if (t.length() > 0.2) arrow(at.clone().addScaledVector(N, size * 0.1).addScaledVector(t.normalize(), size * 0.35), t, size * 0.7);
      } else if ((it.kind === "force" && it.how === "dir") || it.kind === "bearing") { if (d && (it.kind === "force" || d.dot(N) < 0)) { if (d.dot(N) > 0.05) arrow(at.clone().addScaledVector(d, size), d, size); else arrow(at, d, size); } } else if (it.kind === "mass" || it.kind === "tfix") { const m = new THREE.Mesh(new THREE.SphereGeometry(size * 0.13, 10, 8), mat); m.position.copy(at); group.add(m); } else { const v = +it.v, out = ["conv", "glow"].includes(it.kind) || v < 0; if (out) arrow(at.clone().addScaledVector(N, size), N, size); else arrow(at, N.clone().negate(), size); }
    }
  }
}
