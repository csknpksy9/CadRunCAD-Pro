// What CAM shows in the 3D view: the axes of the setup, the raw stock, the tool paths, and the simulation of the cutting.
import * as THREE from "three";
import { getState, log, runtime, setState } from "@/cad/store";
import { MillStock, TurnStock, arcPoints, insertOf, pieces, profileOf } from "@/cad/camsim";
import { OPS, camOf, opName, ready } from "@/cad/cam";
import { cutting, holding } from "@/cad/camtools";
import { setupNow } from "@/cad/commandsCam";

export const OP_COLORS = ["#4FC3F7", "#81C784", "#FFB74D", "#BA68C8", "#F06292", "#4DB6AC", "#DCE775", "#9575CD", "#FF8A65", "#90A4AE"];
const RAPID = new THREE.Color("#FFD54F"), RAW = new THREE.Color("#8D9BB0"), OK = new THREE.Color("#4CAF7A"), LEFT = new THREE.Color("#4F8FE8"), BAD = new THREE.Color("#FF4D4D");
const line = (P, color, o = {}) => new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(P, 3)), new THREE.LineBasicMaterial({ color, ...o }));

// A leaning ball tool cuts as the upright one with the same middle of the ball
const upright = (moves, r) => moves.map((m) => (m[0] === 5 ? [1, m[1] + r * m[4], m[2] + r * m[5], m[3] + r * m[6] - r, m[7]] : m));

export function camScene(scene) {
  const g = new THREE.Group(), pathG = new THREE.Group(), baseG = new THREE.Group(), simG = new THREE.Group();
  g.add(baseG, pathG, simG); g.matrixAutoUpdate = false; scene.add(g);
  let sim = null, was = {};
  const clear = (q) => { while (q.children.length) { const c = q.children.pop(); c.traverse?.((x) => { x.geometry?.dispose(); x.material?.map?.dispose(); x.material?.dispose?.(); }); } };
  const place = (F) => { g.matrix.set(F.x[0], F.y[0], F.n[0], F.o[0], F.x[1], F.y[1], F.n[1], F.o[1], F.x[2], F.y[2], F.n[2], F.o[2], 0, 0, 0, 1); g.matrixWorldNeedsUpdate = true; };
  const letter = (t, color, w) => { const c = document.createElement("canvas"); c.width = c.height = 48; const x = c.getContext("2d"); x.font = '700 36px "IBM Plex Sans", sans-serif'; x.fillStyle = color; x.textAlign = "center"; x.fillText(t, 24, 37); const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false })); m.scale.set(w, w, 1); m.renderOrder = 9; return m; };

  const drawBase = (s, r, setup) => {
    clear(baseG);
    if (!r?.box) return;
    const [x0, y0, z0, x1, y1, z1] = r.box, size = Math.max(x1 - x0, y1 - y0, z1 - z0) * 0.22, turn = setup.kind === "turn";
    for (const [d, c, t] of [[[1, 0, 0], "#FF5A5A", "X"], [[0, 1, 0], "#5CD67A", "Y"], [[0, 0, 1], "#5AA9FF", "Z"]]) {
      if (turn && t === "Y") continue;
      const a = new THREE.ArrowHelper(new THREE.Vector3(...d), new THREE.Vector3(), size, c, size * 0.22, size * 0.1);
      a.line.material.depthTest = a.cone.material.depthTest = false; a.line.renderOrder = a.cone.renderOrder = 8;
      const l = letter(t, c, size * 0.28); l.position.set(...d.map((v) => v * size * 1.18));
      baseG.add(a, l);
    }
    if (!s.camShow.stock) return;
    const P = [], L = r.outline || [];
    for (const q of L) for (let i = 0; i + 3 < q.length; i += 2) for (const z of [z0, z1]) P.push(q[i], q[i + 1], z, q[i + 2], q[i + 3], z);
    for (const q of L) for (let k = 0, n = (q.length - 2) / 2, st = Math.max(1, Math.round(n / (n > 12 ? 8 : n))); k < n; k += st) P.push(q[2 * k], q[2 * k + 1], z0, q[2 * k], q[2 * k + 1], z1);
    baseG.add(line(P, "#C9A25A", { transparent: true, opacity: 0.85 }));
    const V = [];
    for (const q of r.avoid || []) for (let i = 0; i + 3 < q.length; i += 2) for (const z of [z0, z1]) V.push(q[i], q[i + 1], z, q[i + 2], q[i + 3], z);
    if (V.length) baseG.add(line(V, "#FF5A5A"));
  };
  const drawPaths = (s, r, setup, only) => {
    clear(pathG);
    if (!r?.ops || !s.camShow.paths) return;
    const one = only || (s.camSel?.setup === setup.id && s.camSel.op), turn = setup.kind === "turn", P = [], C = [];
    setup.ops.forEach((o, i) => {
      const q = r.ops[o.id], c = new THREE.Color(OP_COLORS[i % OP_COLORS.length]);
      if (o.off || !q?.moves || (one && one !== o.id)) return;
      let at = null;
      for (const m of q.moves) {
        if (m[0] === "comp") continue;
        const b = m.slice(1, 4), rapid = m[0] === 0, k = rapid ? RAPID : c;
        if (at && !(rapid && !s.camShow.rapid)) for (const p of m[0] === 2 || m[0] === 3 ? arcPoints(m, at, turn) : [b]) { P.push(...at, ...p); for (let n = 0; n < 2; n++) C.push(k.r, k.g, k.b); at = p; }
        at = b;
      }
    });
    if (!P.length) return;
    const l = line(P, "#ffffff", { vertexColors: true, transparent: true, opacity: one ? 1 : 0.8 });
    l.geometry.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
    pathG.add(l);
    if (!one) return;
    const ghost = new THREE.LineSegments(l.geometry, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.35, depthTest: false })); // the chosen path also shows faintly through the part
    ghost.renderOrder = 7; pathG.add(ghost);
  };

  // ---------- simulation ----------
  const toolMesh = (t, op, turn) => {
    const steel = new THREE.MeshStandardMaterial({ color: "#E0B040", metalness: 0.4, roughness: 0.4, transparent: true, opacity: 0.85, side: THREE.DoubleSide }), grey = new THREE.MeshStandardMaterial({ color: "#7C8798", metalness: 0.5, roughness: 0.5, transparent: true, opacity: 0.55 }), out = new THREE.Group();
    if (turn && insertOf(t, op)) {
      const S = insertOf(t, op), y0 = Math.min(...S.map((p) => Math.abs(p[1]))), cut = 14, P = clipTall(S, y0 + cut), sh = new THREE.Shape(P.map(([z, r]) => new THREE.Vector2(r, z))), m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 4, bevelEnabled: false }), steel);
      m.rotation.x = Math.PI / 2; // the plane of the shape (r, z) becomes the plane x, z
      m.position.y = 0; out.add(m);
      return out;
    }
    // the cutting part, then neck, shank and holder
    const q = new THREE.Group(), C = cutting(t), top = C[C.length - 1];
    q.add(new THREE.Mesh(new THREE.LatheGeometry([...C, [0, top[1]]].map((p) => new THREE.Vector2(...p)), 32), steel));
    for (const [i, [r, z0, z1]] of holding(t).entries()) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, z1 - z0, 28), i === holding(t).length - 1 ? grey : steel); m.position.y = (z0 + z1) / 2; q.add(m); }
    q.rotation.x = Math.PI / 2; out.add(q);
    return out;
  };
  const clipTall = (S, top) => { const s = Math.sign(S.reduce((a, p) => a + p[1], 0)) || 1; return S.map((p, i) => { if (Math.abs(p[1]) <= top || p[1] * s < 0) return p; const n = [S[i - 1], S[i + 1], S[0], S[S.length - 1]].filter(Boolean).find((q) => Math.abs(q[1]) < top); if (!n) return [p[0], s * top]; const k = (s * top - n[1]) / (p[1] - n[1]); return [n[0] + (p[0] - n[0]) * k, s * top]; }); };
  const begin = (s) => {
    const c = camOf(s.doc), setup = c.setups.find((q) => q.id === s.camSim.setup), r = s.camRes[setup?.id];
    if (!r?.ops) return null;
    const turn = setup.kind === "turn", list = [];
    let at = 0;
    setup.ops.forEach((o, i) => {
      const q = r.ops[o.id], t = c.tools.find((x) => x.id === o.tool), full = ready(o, c);
      if (o.off || !q?.moves || !t || (!turn && OPS[o.k].round)) return; // what turns with the part can not be shown on a field of heights
      const L = pieces(o.k === "five" ? upright(q.moves, t.d / 2) : q.moves, full, turn), time = L.reduce((a, p) => a + p.t, 0);
      list.push({ o, op: full, t, n: i, L, start: at, time, prof: turn ? null : profileOf(t) }); at += time;
    });
    if (!list.length) return null;
    const me = { r, setup, turn, list, total: at, bad: [], told: false, mesh: null, tool: null, compared: null };
    // a tilted plane goes on with what the operations before it in the same clamping have left
    const left = setup.on && c.setups.find((q) => q.id === setup.on), was = left && s.camRes[left.id];
    const spun = left?.kind === "turn", before = was?.ops && was.frame && (spun ? new TurnStock(was, +left.stock?.hole || 0) : new MillStock(was));
    if (before) for (const o of left.ops) { const q = was.ops[o.id], t = c.tools.find((x) => x.id === o.tool), full = ready(o, c); if (!o.off && q?.moves && t) for (const p of pieces(q.moves, full, spun)) spun ? before.cut(p, t, full) : before.cut(p, profileOf(t)); }
    const axes = (F) => [F.x, [F.n[1] * F.x[2] - F.n[2] * F.x[1], F.n[2] * F.x[0] - F.n[0] * F.x[2], F.n[0] * F.x[1] - F.n[1] * F.x[0]], F.n];
    const start = () => {
      const S = new MillStock(r);
      if (!before) return S;
      const A = axes(r.frame), B = axes(was.frame), d = r.frame.o.map((v, i) => v - was.frame.o[i]), M = B.map((b) => [...A.map((a) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]), d[0] * b[0] + d[1] * b[1] + d[2] * b[2]]);
      S.seen(before, (x, y, z) => M.map((m) => m[0] * x + m[1] * y + m[2] * z + m[3]));
      return S;
    };
    const reset = () => { me.stock = turn ? new TurnStock(r, +setup.stock?.hole || 0) : start(); me.k = 0; me.i = 0; me.part_ = 0; me.now = 0; me.bad = []; me.compared = null; me.done = false; };
    reset(); me.reset = reset;
    build(me);
    return me;
  };
  const build = (me) => {
    clear(simG);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.15, roughness: 0.6, side: THREE.DoubleSide });
    if (!me.turn) {
      const { nx, ny, x0, y0, c, z0 } = me.stock, P = new Float32Array(nx * ny * 3), I = new Uint32Array((nx - 1) * (ny - 1) * 6);
      for (let i = 0, k = 0; i < nx; i++) for (let j = 0; j < ny; j++, k += 3) { P[k] = x0 + i * c; P[k + 1] = y0 + j * c; P[k + 2] = z0; }
      for (let i = 0, k = 0; i < nx - 1; i++) for (let j = 0; j < ny - 1; j++) { const a = i * ny + j; I.set([a, a + ny, a + 1, a + 1, a + ny, a + ny + 1], k); k += 6; }
      const q = new THREE.BufferGeometry();
      q.setAttribute("position", new THREE.BufferAttribute(P, 3)); q.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(nx * ny * 3), 3)); q.setAttribute("color", new THREE.BufferAttribute(new Float32Array(nx * ny * 3), 3)); q.setIndex(new THREE.BufferAttribute(I, 1));
      const n = new THREE.Vector3().setFromMatrixColumn(g.matrix, 2), o = new THREE.Vector3(0, 0, z0 + 1e-3).applyMatrix4(g.matrix);
      mat.clippingPlanes = [new THREE.Plane().setFromNormalAndCoplanarPoint(n, o)]; // where nothing is left there is nothing to see
      me.mesh = new THREE.Mesh(q, mat);
    } else me.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    me.mesh.frustumCulled = false; simG.add(me.mesh);
    me.tool = null; me.of = null;
    paint(me);
  };
  const paint = (me) => {
    const S = me.stock, col = (m) => (m ? new THREE.Color(OP_COLORS[(m - 1) % OP_COLORS.length]).lerp(RAW, 0.35) : RAW);
    if (me.turn) {
      if (!S.dirty) return;
      S.dirty = false;
      const N = 350, M = 40, sw = Math.PI * 1.5, P = [], C = [], I = [], z = (k) => S.z0 + ((S.z1 - S.z0) * k) / N, at = (A, k) => A[Math.round((k * S.n) / N)], any = (k) => k >= 0 && k <= N && at(S.out, k) > at(S.in, k), ro = (k) => (any(k) ? at(S.out, k) : any(k - 1) ? at(S.in, k - 1) : any(k + 1) ? at(S.in, k + 1) : 0), c = [RAW.r, RAW.g, RAW.b], c2 = [0.55, 0.6, 0.68], pt = (r, a, h, q) => { P.push(r * Math.cos(a), r * Math.sin(a), h); C.push(...q); return P.length / 3 - 1; };
      for (const [rad, q] of [[ro, c], [(k) => Math.min(at(S.in, k), S.R), c2]]) {
        const base = P.length / 3;
        for (let k = 0; k <= N; k++) for (let j = 0; j <= M; j++) pt(rad(k), (sw * j) / M, z(k), q);
        for (let k = 0; k < N; k++) if (any(k) || any(k + 1)) for (let j = 0; j < M; j++) { const a = base + k * (M + 1) + j; I.push(a, a + 1, a + M + 1, a + 1, a + M + 2, a + M + 1); }
      }
      const lid = [0.82, 0.55, 0.3];
      for (const a of [0, sw]) for (let k = 0; k < N; k++) { const o0 = at(S.out, k), i0 = Math.min(at(S.in, k), o0), o1 = at(S.out, k + 1), i1 = Math.min(at(S.in, k + 1), o1); if (o0 > i0 || o1 > i1) { const v = [pt(i0, a, z(k), lid), pt(o0, a, z(k), lid), pt(i1, a, z(k + 1), lid), pt(o1, a, z(k + 1), lid)]; I.push(v[0], v[1], v[2], v[1], v[3], v[2]); } }
      for (const k of [0, N]) if (at(S.out, k) > at(S.in, k)) for (let j = 0; j < M; j++) { const a0 = (sw * j) / M, a1 = (sw * (j + 1)) / M, v = [pt(at(S.in, k), a0, z(k), c), pt(at(S.out, k), a0, z(k), c), pt(at(S.in, k), a1, z(k), c), pt(at(S.out, k), a1, z(k), c)]; I.push(v[0], v[1], v[2], v[1], v[3], v[2]); }
      const q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); q.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); q.setIndex(I); q.computeVertexNormals();
      me.mesh.geometry.dispose(); me.mesh.geometry = q;
      return;
    }
    const { nx, ny, H, by, c } = S, [i0, j0, i1, j1] = S.dirty[2] < 0 ? [0, 0, nx - 1, ny - 1] : [Math.max(0, S.dirty[0] - 1), Math.max(0, S.dirty[1] - 1), Math.min(nx - 1, S.dirty[2] + 1), Math.min(ny - 1, S.dirty[3] + 1)];
    if (S.dirty[2] < 0 && me.seen === S) return;
    me.seen = S; S.clean();
    const A = me.mesh.geometry.attributes, P = A.position.array, N = A.normal.array, C = A.color.array, tone = Array.from({ length: 256 }, (_, m) => col(m));
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = i * ny + j, a = H[i ? k - ny : k], b = H[i < nx - 1 ? k + ny : k], d = H[j ? k - 1 : k], e = H[j < ny - 1 ? k + 1 : k], x = (a - b) / (2 * c), y = (d - e) / (2 * c), l = Math.hypot(x, y, 1), t = me.compared ? me.compared.tone[k] : tone[by[k]];
      P[3 * k + 2] = H[k]; N[3 * k] = x / l; N[3 * k + 1] = y / l; N[3 * k + 2] = 1 / l; C[3 * k] = t.r; C[3 * k + 1] = t.g; C[3 * k + 2] = t.b;
    }
    A.position.needsUpdate = A.normal.needsUpdate = A.color.needsUpdate = true;
  };
  const hit = (me, q, p, deep) => { const prev = me.bad.find((b) => b.op === q.o.id); if (prev) { prev.n++; prev.deep = Math.max(prev.deep, deep); } else me.bad.push({ op: q.o.id, name: opName(q.o), deep, n: 1, at: p.b }); };
  // Goes on by some minutes of machining, for at most ms of computing. Returns false when it did not get there.
  const go = (me, min, ms) => {
    const t0 = performance.now(), end = Math.min(me.total, me.now + min);
    let n = 0;
    while (me.k < me.list.length) {
      const q = me.list[me.k], p = q.L[me.i];
      if (!p) { me.k++; me.i = 0; me.part_ = 0; me.now = Math.max(me.now, q.start + q.time); continue; }
      const left = p.t * (1 - me.part_), room = end - me.now, f = left <= room + 1e-12 ? 1 : me.part_ + room / p.t, at = (v) => p.a.map((x, i) => x + (p.b[i] - x) * v), piece = me.part_ || f < 1 ? { ...p, a: at(me.part_), b: at(f) } : p;
      const deep = me.turn ? me.stock.cut(piece, q.t, q.op) : me.stock.cut(piece, q.prof, (q.n % 254) + 1);
      if (deep > 0.02) hit(me, q, p, deep);
      me.pos = piece.b; me.cur = q; me.move = p.i;
      if (f < 1) { me.part_ = f; me.now = end; return true; }
      me.now += left; me.i++; me.part_ = 0;
      if (me.now >= end - 1e-12 && min < 1e8) return true;
      if (++n % 20 === 0 && performance.now() - t0 > ms) return false;
    }
    me.now = me.total; me.done = true;
    return true;
  };
  const showTool = (me) => {
    if (!me.cur) return;
    if (me.of !== me.cur) { drawPaths(getState(), me.r, me.setup, me.cur.o.id); if (me.tool) { simG.remove(me.tool); me.tool.traverse((x) => { x.geometry?.dispose(); x.material?.dispose(); }); } me.of = me.cur; me.tool = toolMesh(me.cur.t, me.cur.op, me.turn); simG.add(me.tool); }
    me.tool.position.set(...me.pos); me.tool.visible = !me.done;
  };
  const compare = (me) => {
    if (me.turn) return;
    const s = getState(), inv = g.matrix.clone().invert(), v = new THREE.Vector3(), T = [], want = me.setup.bodies?.length ? new Set(me.setup.bodies) : null;
    for (const b of s.bodies) if (b.solid !== false && (!want || want.has(b.id))) for (const i of b.indices) { v.fromArray(b.positions, i * 3).applyMatrix4(inv); T.push(v.x, v.y, v.z); }
    const P = me.stock.part(T), w = me.setup.on ? 2 : 1, q = me.stock.compare(P, w), { ny, nx, H, c } = me.stock, tone = new Array(nx * ny).fill(OK);
    for (let i = w; i < nx - w; i++) for (let j = w; j < ny - w; j++) { const k = i * ny + j, [lo, hi] = me.stock.around(P, k, w); if (H[k] < lo - 0.05) tone[k] = BAD; else if (H[k] > hi + 0.05 + c * 0.1) tone[k] = LEFT; }
    me.compared = { ...q, tone }; me.seen = null; paint(me); tell(me, true);
  };
  let said = 0;
  const tell = (me, force) => {
    const t = performance.now();
    if (!force && t - said < 160) return;
    said = t;
    setState({ camInfo: { now: me.now, total: me.total, op: me.cur?.o.id, name: me.cur ? opName(me.cur.o) : "", move: me.move, of: me.cur ? me.r.ops[me.cur.o.id].moves.length : 0, pos: me.pos, turn: me.turn, bad: me.bad, done: me.done, compared: me.compared && { gouge: me.compared.gouge, left: me.compared.left }, marks: me.list.map((q) => ({ id: q.o.id, name: opName(q.o), at: q.start / (me.total || 1), n: q.n })) } });
  };
  const jump = (me, to) => { if (to < me.now - 1e-9) { me.reset(); me.seen = null; } else if (me.compared) { me.compared = null; me.seen = null; } me.want = to; };
  runtime.camSim = {
    seek: (f) => sim && jump(sim, sim.total * f),
    end: () => sim && jump(sim, sim.total),
    // one move further, or back
    move: (d) => { if (!sim) return; let q = sim.list[Math.min(sim.k, sim.list.length - 1)], i = Math.min(sim.i, q.L.length); const T = q.L.slice(0, i).reduce((a, p) => a + p.t, 0); if (d > 0) { const p = q.L[i] || null; jump(sim, p ? q.start + T + p.t : Math.min(sim.total, sim.now + 1e-6)); } else jump(sim, Math.max(0, i > 1 ? q.start + T - q.L[i - 1].t : q.start - 1e-9)); },
    op: (d) => { if (!sim) return; const k = sim.list.findIndex((q) => sim.now < q.start + q.time - 1e-9), i = k < 0 ? sim.list.length : k; jump(sim, d > 0 ? (sim.list[i] ? sim.list[i].start + sim.list[i].time : sim.total) : i < sim.list.length && sim.now > sim.list[i].start + 1e-6 ? sim.list[i].start : sim.list[Math.max(0, i - 1)].start); },
    compare: () => sim && compare(sim),
    get state() { return sim; },
  };
  const tick = (dt) => {
    if (!sim) return;
    const q = getState().camSim;
    if (!q) return;
    if (sim.want != null) { if (go(sim, Math.max(0, sim.want - sim.now), 30)) sim.want = null; } else if (q.playing && !sim.done) go(sim, (dt * q.speed) / 60, 24); else return;
    paint(sim); showTool(sim);
    const over = sim.done && sim.want == null;
    if (over && q.playing) setState({ camSim: { ...q, playing: false } });
    if (over && !sim.told) { sim.told = true; sim.bad.forEach((b) => log(`${b.name}: hızlı hareket malzemeye giriyor (${b.deep.toFixed(2)} mm)`, "err")); if (!sim.bad.length) log("Simülasyon bitti: hızlı hareketlerde çarpma yok", "result"); }
    tell(sim, over || (sim.want == null && !q.playing));
  };
  // Follows the state of the program. Returns whether the simulation takes the place of the model.
  const sync = (s) => {
    const on = s.ribbon === "cam" && s.mode === "3d", setup = on ? setupNow(s) : null, r = setup && s.camRes[setup.id];
    g.visible = !!r?.frame;
    const now = { r, sel: s.camSel, show: s.camShow, sim: s.camSim?.stamp, ops: setup?.ops, on };
    const changed = Object.keys(now).some((k) => now[k] !== was[k]), again = now.sim !== was.sim || now.r !== was.r || on !== was.on;
    if (!changed) return !!sim && on;
    was = now;
    if (g.visible) place(r.frame);
    drawBase(s, r, setup || {}); drawPaths(s, r, setup || { ops: [] }, !again && sim?.cur?.o.id);
    if (again) { clear(simG); sim = on && s.camSim && r?.ops ? begin(s) : null; if (sim) setTimeout(() => sim && tell(sim, true), 0); }
    pathG.visible = !sim || s.camShow.paths;
    return !!sim && on;
  };
  return { sync, tick, box: () => (g.visible ? new THREE.Box3().setFromObject(baseG) : null) };
}
