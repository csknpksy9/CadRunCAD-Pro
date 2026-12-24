import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { commit, getState, log, setState, subscribe, useStore, setCursor, entColor, layerOf, runtime } from "@/cad/store";
import { cornerPlace, cornerRef } from "@/cad/bodyfaces";
import { fits, isActive, respond, run, submitText } from "@/cad/engine";
import { openSketch } from "@/cad/commandsSketch";
import { samplePts } from "@/cad/geom";
import { CURVES } from "@/cad/featuredefs";
import { PLANES, STD_FRAMES, areasOf, fromFrame, needs, sameRef, sketchLines, toFrame } from "@/cad/solid";
import { lookOf, placeOn, strip } from "@/cad/analysis";
import { SectionBar } from "./SectionBar";
import { AnalysisBar } from "./AnalysisBar";
import { ResultBar } from "./ResultBar";
import { SIGN, drawSigns, resultLayer } from "./resultLayer";
import { activeStudy, setView as setResultView } from "@/cad/commandsSim";
import { modelEnts } from "@/cad/spaces";
import { everyFeature, isComponent, partColor } from "@/cad/parts";
import { ONE, inverse, moveBy, mul, placesOf, pullTo, withPlaces } from "@/cad/mates";
import { enterPart } from "@/cad/commandsAsm";
import { isComp } from "@/cad/placing";
import { lookOfBody, paintsOf } from "@/cad/looks";
import { makeStudio } from "@/cad/studio";
import { LookPanel } from "./LookPanel";
import { faceOf } from "@/cad/pmi";
import { lookingAt, makeOverlay } from "@/cad/overlay3d";
import { addMark, dropMark, markAt } from "@/cad/marks";
import { changePmi } from "@/cad/commandsPmi";
import { MarkupBar } from "./MarkupBar";
import { OnModel } from "./OnModel";
import { editFeature, endEdit } from "@/cad/editmodel";
import { ViewCube } from "./ViewCube";
import { CamBar } from "./CamBar";
import { camScene } from "./camScene";
import { BodyLines, BodyMesh, geometryOf, mayOwn, patch, placeOf } from "./bodyGeo";

// The reference plane that a square view looks onto
const FACING = { top: "XY", bottom: "XY", front: "XZ", back: "XZ", left: "YZ", right: "YZ" };
const VIEWS = {
  top: [0, 0, 1], bottom: [0, 0, -1], front: [0, -1, 0], back: [0, 1, 0], left: [-1, 0, 0], right: [1, 0, 0],
  iso: [-1, -1, 1], iso2: [1, -1, 1],
};
const GHOST = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); // wire frame: faces are not seen but can be picked
GHOST.userData.cached = true;
const SKETCH = new Set(["line", "arc", "circle", "polyline", "ellipse", "spline"]);

export const Viewport3D = () => {
  const host = useRef(null), over = useRef(null);
  const cubeRef = useRef(null), drag = useStore((s) => s.drag3d);

  useEffect(() => {
    const el = host.current;
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, stencil: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setClearColor(0x12161f);
    el.appendChild(renderer.domElement);
    renderer.domElement.setAttribute("data-testid", "cad-viewport-3d");
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 1e6);
    camera.up.set(0, 0, 1);
    camera.position.set(-180, -220, 180);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.15;
    controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
    const sky = new THREE.HemisphereLight(0xdfe8f5, 0x1a1e27, 1.4);
    scene.add(sky);
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    scene.add(sun);
    const grid = new THREE.GridHelper(1000, 100, 0x2a3240, 0x1a1f29);
    grid.rotation.x = Math.PI / 2;
    scene.add(grid);
    const axes = new THREE.AxesHelper(40);
    scene.add(axes);
    const bodiesG = new THREE.Group(), sketchG = new THREE.Group(), meshG = new THREE.Group(), planeG = new THREE.Group(), markG = new THREE.Group(), hoverG = new THREE.Group(), cellG = new THREE.Group(), dragG = new THREE.Group(), capG = new THREE.Group(), lookG = new THREE.Group();
    scene.add(bodiesG, sketchG, meshG, planeG, markG, hoverG, cellG, dragG, capG, lookG);
    const signG = new THREE.Group(), results = resultLayer();
    scene.add(signG, results.group);
    renderer.localClippingEnabled = true;
    const cam = camScene(scene);
    let cut = null; // the plane that opens the picture, or null
    const ray = new THREE.Raycaster();
    ray.params.Line.threshold = 2;
    const ground = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    const matCache = {};

    const studio = makeStudio(renderer, scene, camera, controls);
    const PLAIN = { k: "steel", color: "#aab2bd", metal: 0.6, rough: 0.42 };
    // In the working view a look gives its colour only; the realistic view shows it whole
    const skin = (kind, id, hl, tint, own) => {
      const s = getState(), q = own || lookOfBody(s.doc, id, s.visual === "real");
      return s.visual === "real" ? studio.material(q || (tint ? { ...PLAIN, k: "paint", color: tint, metal: 0.1 } : PLAIN), hl && !s.lookPanel) : mat(kind, hl, q?.color || tint, q?.clear);
    };
    const mat = (kind, hl, tint, clear) => {
      const key = kind + hl + (tint || "") + (clear ? "~" : "");
      if (!matCache[key]) {
        matCache[key] = new THREE.MeshStandardMaterial({
          color: hl ? 0x4fc3f7 : tint || (kind === "mesh" ? 0xb8a07a : 0x9aa9bd), metalness: 0.25, roughness: 0.55,
          side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, ...(clear ? { transparent: true, opacity: 0.35, depthWrite: false } : {}),
        });
        matCache[key].userData.cached = true;
      }
      return matCache[key];
    };

    const clear = (g) => { while (g.children.length) { const c = g.children.pop(); c.material?.map?.dispose(); if (!c.geometry?.userData.shared) c.geometry?.dispose(); if (c.material && !c.material.userData.cached) c.material.dispose(); } };

    const inks = new Map(), ink = (color) => { let m = inks.get(color); if (!m) { inks.set(color, (m = new THREE.LineBasicMaterial({ color }))); m.userData.cached = true; } return m; };
    // The pictures of the bodies: only those of new or changed bodies are made, the others get their new material
    let made = new Map(); // body → { m, l, coats }
    const buildBodies = () => {
      clear(meshG);
      const s = getState(), hl = new Set([...(s.hlBodies || []), s.selectedBody]), old = made;
      const comps = new Map(s.doc.features.filter(isComponent).map((f) => [f.id, f.params.part])), tints = new Map(), tint = (id) => { const p = comps.get(id.split("/")[0]); if (p && !tints.has(p)) tints.set(p, partColor(s.doc, p)); return tints.get(p); };
      const wire = s.visual === "wire", edges = !["shaded", "real"].includes(s.visual), real = s.visual === "real";
      const P = paintsOf(s.doc), painted = (b) => { const M = new Map(); for (const { ref, look } of P) if (mayOwn(b, ref.f)) { const f = faceOf(b, ref); if (f) M.set(f, look); } return [...M].map(([f, look]) => ({ f, look })); };
      if (real) studio.measure(box0()); // the grain of a surface goes with the size of the model
      made = new Map(); bodiesG.children.length = 0;
      for (const b of s.bodies) {
        let q = old.get(b);
        old.delete(b);
        if (!q) {
          const g = geometryOf(b.shape), at = placeOf(b);
          q = { m: new BodyMesh(g.solid), l: new BodyLines(g.lines), coats: [] };
          for (const x of [q.m, q.l]) { x.userData = { body: b.id, b, at }; x.parent = bodiesG; }
        }
        made.set(b, q);
        const m = q.m, on = hl.has(b.id);
        m.material = skin("solid", b.id, on, tint(b.id));
        m.castShadow = m.receiveShadow = !m.material.userData.clear;
        if (wire) m.material = GHOST;
        q.l.material = ink(on ? 0x00e5ff : wire ? 0xc9d1d9 : 0x0b0d10);
        q.l.visible = edges || wire;
        bodiesG.children.push(m);
        for (const x of q.coats) { x.geometry.dispose(); x.material.dispose(); }
        q.coats = [];
        if (P.length && !wire && !on) for (const { f, look } of painted(b)) {
          const x = new THREE.Mesh(patch(b, [f]), skin("solid", b.id, false, null, look).clone());
          x.geometry.computeVertexNormals();
          Object.assign(x.material, { polygonOffset: true, polygonOffsetFactor: real ? -1 : 0, polygonOffsetUnits: real ? -1 : 0, onBeforeCompile: x.material.onBeforeCompile });
          x.material.userData = {}; x.raycast = () => {}; x.receiveShadow = true; x.userData = { body: b.id, coat: true }; x.parent = bodiesG;
          q.coats.push(x); bodiesG.children.push(x);
        }
        bodiesG.children.push(q.l);
      }
      for (const q of old.values()) for (const x of q.coats) { x.geometry.dispose(); x.material.dispose(); }
      const meshes = (F, m, own, deep = 0) => F.flatMap((f) => (f.suppressed ? [] : f.type === "mesh" ? [{ f, m, own }] : isComponent(f) && deep < 20 && s.doc.parts?.[f.params.part] ? meshes(s.doc.parts[f.params.part].features, mul(m, f.params.m || ONE), own || f.id, deep + 1) : []));
      for (const { f, m: at, own } of everyFeature(s.doc).some((f) => f.type === "mesh") ? meshes(s.doc.features, ONE, null) : []) {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(f.params.positions, 3));
        g.computeVertexNormals();
        const m = new THREE.Mesh(g, skin("mesh", own || f.id, hl.has(f.id)));
        m.castShadow = m.receiveShadow = true;
        m.userData.body = own || f.id;
        g.applyMatrix4(matrix(at));
        if (wire) m.material = new THREE.MeshBasicMaterial({ wireframe: true, color: 0xc9d1d9 });
        meshG.add(m);
      }
    };
    // ---------- components that are being dragged or taken apart for the view ----------
    const matrix = (m) => new THREE.Matrix4().set(...m, 0, 0, 0, 1);
    let moves = new Map();
    const placeBodies = () => {
      const { live, explode, bodies } = getState(), all = new THREE.Box3(), own = new Map();
      moves = new Map();
      for (const b of live || explode ? bodies : []) { const c = b.id.split("/")[0], q = new THREE.Box3(new THREE.Vector3(...b.bbox.slice(0, 3)), new THREE.Vector3(...b.bbox.slice(3))); all.union(q); own.set(c, (own.get(c) || new THREE.Box3()).union(q)); }
      const mid = all.getCenter(new THREE.Vector3());
      for (const [c, q] of own) { const m = matrix(live?.get(c) || ONE); if (explode) m.premultiply(new THREE.Matrix4().makeTranslation(q.getCenter(new THREE.Vector3()).sub(mid).multiplyScalar(explode))); moves.set(c, m); }
      for (const x of bodiesG.children) moveTo(x, x.userData.body);
    };
    const like = (m, material) => { const x = new THREE.Mesh(m.geometry, material); x.userData.at = m.userData.at; return x; }; // the same body once more
    const moveTo = (x, id) => { x.matrixAutoUpdate = false; const m = moves.get(id.split("/")[0]); if (m) x.matrix.copy(m); else x.matrix.identity(); if (x.userData.at) x.matrix.multiply(x.userData.at); x.matrixWorldNeedsUpdate = true; return x; };
    // ---------- the model coloured by an analysis ----------
    const tube = (pts, color, w) => {
      const V = pts.map((p) => new THREE.Vector3(...p)), path = new THREE.CurvePath();
      for (let i = 1; i < V.length; i++) if (V[i].distanceTo(V[i - 1]) > 1e-9) path.add(new THREE.LineCurve3(V[i - 1], V[i]));
      if (!path.curves.length) return null;
      const m = new THREE.Mesh(new THREE.TubeGeometry(path, Math.max(4, path.curves.length * 2), pixel() * w, 6), new THREE.MeshBasicMaterial({ color }));
      m.renderOrder = 6;
      return m;
    };
    const zebra = (n) => new THREE.ShaderMaterial({
      uniforms: { n: { value: n } }, side: THREE.DoubleSide, clipping: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
      vertexShader: "#include <clipping_planes_pars_vertex>\nvarying vec3 N; varying vec3 V;\nvoid main() {\n#include <begin_vertex>\n#include <project_vertex>\n#include <clipping_planes_vertex>\nN = normalMatrix * normal; V = mvPosition.xyz; }",
      fragmentShader: "#include <clipping_planes_pars_fragment>\nuniform float n; varying vec3 N; varying vec3 V;\nvoid main() {\n#include <clipping_planes_fragment>\nvec3 m = normalize(N); if (dot(m, V) > 0.0) m = -m; vec3 r = reflect(normalize(V), m); float t = asin(clamp(r.y, -1.0, 1.0)) / 3.14159265 * n; float w = max(fwidth(t), 1e-4), q = abs(fract(t) - 0.5) - 0.25; float k = smoothstep(-w, w, q); gl_FragColor = vec4(mix(vec3(0.03), vec3(0.97), k), 1.0); }",
    });
    const buildLook = () => {
      clear(lookG);
      const s = getState(), a = s.analysis, L = a && lookOf(a), own = new Set(a?.data?.bodies?.map((b) => b.id)), plain = a?.kind === "zebra";
      for (const m of bodiesG.children) if (m.isMesh) m.visible = !a || !(plain || own.has(m.userData.body) || L.ghost);
      if (!a) return;
      const add = (m, id) => { if (m) { m.material.clippingPlanes = cut ? [cut] : null; lookG.add(id ? moveTo(m, id) : m); } };
      if (plain) for (const m of [...bodiesG.children]) if (m.isMesh && !m.userData.coat) add(like(m, zebra(a.o.n)), m.userData.body);
      if (L.ghost) for (const m of [...bodiesG.children]) if (m.isMesh && !m.userData.coat) add(like(m, new THREE.MeshStandardMaterial({ color: 0x7d8796, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide })), m.userData.body);
      if (a.data?.bodies?.length && L.range) {
        const at = placeOn(a);
        for (const b of a.data.bodies) {
          const g = new THREE.BufferGeometry(), uv = new Float32Array(b.values.length * 2).fill(0.5), px = strip(a), t = new THREE.DataTexture(px, px.length / 4, 1);
          b.values.forEach((v, i) => { uv[2 * i] = at(v); });
          t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
          g.setAttribute("position", new THREE.Float32BufferAttribute(b.positions, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(b.normals, 3)); g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); g.setIndex(b.indices);
          add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, metalness: 0, roughness: 0.75, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })), b.id);
        }
      }
      for (const q of a.data?.lines || []) { const c = L.line ? L.line(a, q) : "#ffffff"; if (c) add(tube(q.pts, c, 1.5), q.body); }
      if (a.line) add(tube(a.line, "#00e5ff", 2.2));
      if (a.mark) { const m = new THREE.Mesh(new THREE.SphereGeometry(pixel() * 6, 16, 12), new THREE.MeshBasicMaterial({ color: 0x00e5ff, depthTest: false })); m.position.set(...a.mark); m.renderOrder = 9; lookG.add(m); }
    };
    // ---------- the picture cut open ----------
    const buildSection = () => {
      clear(capG);
      const s = getState(), q = s.section;
      cut = null;
      if (q && s.bodies.length) {
        const k = q.flip ? -1 : 1, n = new THREE.Vector3(...q.F.n).multiplyScalar(k), at = new THREE.Vector3(...fromFrame(q.F, 0, 0, q.d));
        cut = new THREE.Plane(n.clone().negate(), n.dot(at));
        const planes = [cut], pass = (side, op) => new THREE.MeshBasicMaterial({ side, clippingPlanes: planes, colorWrite: false, depthWrite: false, depthTest: false, stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, stencilFail: op, stencilZFail: op, stencilZPass: op });
        const sheets = new Set(s.bodies.filter((b) => !b.solid).map((b) => b.id)); // nothing to fill inside a sheet
        for (const m of bodiesG.children) if (m.isMesh && !m.userData.coat && !sheets.has(m.userData.body)) for (const [side, op] of [[THREE.BackSide, THREE.IncrementWrapStencilOp], [THREE.FrontSide, THREE.DecrementWrapStencilOp]]) { const x = like(m, pass(side, op)); x.renderOrder = 1; capG.add(moveTo(x, m.userData.body)); }
        const b = modelBox(), R = b.getSize(new THREE.Vector3()).length() + 10, c = b.getCenter(new THREE.Vector3()), foot = cut.projectPoint(c, new THREE.Vector3());
        const g = new THREE.PlaneGeometry(2 * R, 2 * R), cap = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xd08a4a, metalness: 0, roughness: 0.9, side: THREE.DoubleSide, stencilWrite: true, stencilRef: 0, stencilFunc: THREE.NotEqualStencilFunc, stencilFail: THREE.ReplaceStencilOp, stencilZFail: THREE.ReplaceStencilOp, stencilZPass: THREE.ReplaceStencilOp }));
        cap.position.copy(foot); cap.lookAt(foot.clone().add(n)); cap.renderOrder = 2;
        cap.onAfterRender = (r) => r.clearStencil();
        capG.add(cap);
      }
      for (const m of [...bodiesG.children, ...markG.children, ...hoverG.children]) m.material.clippingPlanes = cut ? [cut] : null;
    };
    // ---------- analyses ----------
    // Results take the place of the model, except while something has to be picked on it
    const showResults = () => {
      const s = getState(), on = s.ribbon !== "cam" && !!s.sim.view && !!s.sim.results[s.sim.view.id] && !["pick", "body", "bodies", "point3d", "move3d"].includes(s.prompt?.kind);
      results.group.visible = on;
      bodiesG.visible = meshG.visible = capG.visible = markG.visible = hoverG.visible = !on;
      signG.visible = !on;
    };
    const buildSigns = () => {
      clear(signG);
      const s = getState(), study = ["sim", "hazirlik"].includes(s.ribbon) && !s.explode && !s.live ? activeStudy(s) : null;
      if (!study || !s.bodies.length) return;
      const it = s.sim.item, own = it && (it.list === "refine" ? study.mesh.refine : study[it.list])?.find((q) => q.id === it.id);
      if (own && s.ribbon === "sim") for (const r of own.refs || []) paint(signG, r, SIGN[it.list] || 0xffb300);
      if (s.ribbon === "sim") drawSigns(signG, s, study, modelBox().getSize(new THREE.Vector3()).length() * 0.075);
    };
    // ---------- areas of a sketch to choose from ----------
    const buildCells = () => {
      clear(cellG);
      const s = getState(), F = s.cells && s.frames[s.cells.id];
      if (!F) return;
      for (const c of s.cells.list) {
        const on = s.pick3d.some((q) => sameRef(q.ref, { area: c.p })), hot = s.hover3d && sameRef(s.hover3d.ref, { area: c.p }), shape = new THREE.Shape(c.outer.map((p) => new THREE.Vector2(...p)));
        shape.holes = c.holes.map((h) => new THREE.Path(h.map((p) => new THREE.Vector2(...p))));
        const g = new THREE.ShapeGeometry(shape), P = g.attributes.position;
        for (let i = 0; i < P.count; i++) P.setXYZ(i, ...fromFrame(F, P.getX(i), P.getY(i)));
        const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: on ? 0x00e5ff : hot ? 0xffb300 : 0x5ab0ff, transparent: true, opacity: on ? 0.6 : hot ? 0.5 : 0.2, side: THREE.DoubleSide, depthWrite: false, depthTest: false }));
        m.renderOrder = 7; m.userData.area = c.p;
        cellG.add(m);
      }
    };
    // ---------- a size pulled with the mouse ----------
    const pulled = () => getState().prompt?.drag || getState().pull3d;
    const buildDrag = () => {
      clear(dragG);
      const q = pulled(), t = getState().drag3d;
      if (!q || t == null) return;
      const v = new THREE.Vector3(...q.n).multiplyScalar(t), line = (pts) => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xffb300, depthTest: false })); l.renderOrder = 8; dragG.add(l); };
      const p = new THREE.Vector3(...q.p);
      line([p, p.clone().add(v)]);
      for (const l of q.lines || []) { const a = l.map((x) => new THREE.Vector3(...x)); line(a.map((x) => x.clone().add(v))); line([a[0], a[0].clone().add(v)]); }
      for (const ref of q.faces || []) for (const b of getState().bodies) if (mayOwn(b, ref.f)) for (const f of b.faces) if (f.f === ref.f && f.i === ref.i && f.t === "plane") { const m = new THREE.Mesh(patch(b, [f]), new THREE.MeshBasicMaterial({ color: 0xffb300, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false })); m.position.copy(v); dragG.add(m); }
    };
    // How far along the pull the cursor is, in steps that suit the zoom
    const pullAt = (ev, q) => {
      hits(ev, []);
      const o = new THREE.Vector3(...q.p), n = new THREE.Vector3(...q.n), w = o.clone().sub(ray.ray.origin), b = n.dot(ray.ray.direction), den = 1 - b * b;
      if (den < 1e-3) return null; // seen end on
      const t = (b * w.dot(ray.ray.direction) - w.dot(n)) / den, raw = pixel() * 6, e = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].find((k) => k * e >= raw) * e;
      return +(Math.round(t / step) * step).toFixed(6);
    };
    // ---------- one face or edge of a body, drawn over it ----------
    const edgeGeo = (b, q) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(b.edges.slice(q.s * 6, (q.s + q.c) * 6), 3)); return g; };
    const paint = (group, ref, color) => {
      const s = getState();
      for (const b of s.bodies) {
        if (!mayOwn(b, ref.f) && !ref.e?.some((n) => mayOwn(b, n))) continue;
        if (ref.f) for (const f of b.faces || []) if (f.f === ref.f && (ref.n == null || ref.n !== f.n || f.i === ref.i)) {
          const m = new THREE.Mesh(patch(b, [f]), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }));
          group.add(moveTo(m, b.id));
        }
        if (ref.x) { const p = cornerPlace(b, ref); if (p) { const m = new THREE.Mesh(new THREE.SphereGeometry(pixel() * 6, 16, 12), new THREE.MeshBasicMaterial({ color, depthTest: false })); m.geometry.translate(...p); m.renderOrder = 7; group.add(moveTo(m, b.id)); } continue; }
        if (ref.e) for (const q of b.edgeGroups || []) if (q.e[0] === ref.e[0] && q.e[1] === ref.e[1] && (ref.n !== q.n || q.i === ref.i)) {
          const l = new THREE.LineSegments(edgeGeo(b, q), new THREE.LineBasicMaterial({ color, depthTest: false }));
          l.renderOrder = 5; group.add(moveTo(l, b.id));
          // WebGL draws lines one pixel wide, so a chosen edge also gets a thin tube
          const pts = []; for (let i = q.s; i <= q.s + q.c; i++) { const k = i < q.s + q.c ? i * 6 : i * 6 - 3; pts.push(new THREE.Vector3(...b.edges.slice(k, k + 3))); }
          const path = new THREE.CurvePath(); for (let i = 1; i < pts.length; i++) if (pts[i].distanceTo(pts[i - 1]) > 1e-9) path.add(new THREE.LineCurve3(pts[i - 1], pts[i]));
          if (path.curves.length) { const t = new THREE.Mesh(new THREE.TubeGeometry(path, Math.max(8, path.curves.length * 2), pixel() * 1.6, 6), new THREE.MeshBasicMaterial({ color, depthTest: false })); t.renderOrder = 6; group.add(moveTo(t, b.id)); }
        }
      }
    };
    const pixel = () => (2 * camera.position.distanceTo(controls.target) * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, renderer.domElement.clientHeight);
    const buildMarks = () => {
      clear(markG);
      const s = getState();
      for (const q of s.pick3d) paint(markG, q.ref, 0x00e5ff);
      const F = new Set([s.selectedFeature, ...s.pick3d.map((q) => q.ref.feature)].filter(Boolean));
      const own = (material) => Object.assign(material, { transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
      if (F.size) for (const b of s.bodies) {
        const all = b.pre && F.has(b.pre.split("/")[0]); // every face comes from what is chosen
        if (b.pre && !all) continue;
        const L = all ? null : b.faces.filter((f) => F.has(f.f.split("/")[0]) && !s.pick3d.some((q) => q.ref.f === f.f));
        if (!all && !L.length) continue;
        const m = all ? like(made.get(b)?.m || { geometry: geometryOf(b.shape).solid, userData: { at: placeOf(b) } }, own(new THREE.MeshBasicMaterial({ color: 0x2f8fd6 }))) : new THREE.Mesh(patch(b, L), own(new THREE.MeshBasicMaterial({ color: 0x2f8fd6 })));
        markG.add(moveTo(m, b.id));
      }
    };
    const buildHover = () => { clear(hoverG); const h = getState().hover3d; if (h && !getState().pick3d.some((q) => sameRef(q.ref, h.ref))) paint(hoverG, h.ref, 0xffb300); };

    // ---------- reference planes ----------
    const buildPlanes = () => {
      clear(planeG);
      const s = getState(), b = modelBox(), R = Math.max(30, b.getSize(new THREE.Vector3()).length() * 0.62), wants = s.prompt?.kind === "pick" && s.prompt.accept.some((k) => k === "plane" || k === "axis");
      const list = [...Object.keys(PLANES).map((k) => ({ ref: { std: k }, F: STD_FRAMES[k], name: PLANES[k] })), ...s.doc.features.filter((f) => f.type === "plane" && !f.suppressed && s.frames[f.id]).map((f) => ({ ref: { plane: f.id }, F: s.frames[f.id], name: f.name }))];
      const alone = !!s.prompt || s.doc.features.some((f) => f.type === "sketch" && f.id === s.selectedFeature) || s.pick3d.some((q) => q.ref.std || q.ref.plane); // the others only stand in the way of the chosen one
      for (const { ref, F, name } of list) {
        const on = s.pick3d.some((q) => sameRef(q.ref, ref)) || (ref.plane && ref.plane === s.selectedFeature), hot = s.hover3d && sameRef(s.hover3d.ref, ref);
        if (!on && !wants && (alone || !s.showPlanes || (ref.std && s.bodies.length > 0))) continue;
        const c = b.getCenter(new THREE.Vector3()), d = [c.x - F.o[0], c.y - F.o[1], c.z - F.o[2]], dot = (a) => d[0] * a[0] + d[1] * a[1] + d[2] * a[2], u = ref.std && !s.bodies.length ? 0 : dot(F.x), v = ref.std && !s.bodies.length ? 0 : dot(F.y), P = [[-R, -R], [R, -R], [R, R], [-R, R]].map(([x, y]) => new THREE.Vector3(...fromFrame(F, u + x, v + y)));
        const g = new THREE.BufferGeometry().setFromPoints([P[0], P[1], P[2], P[0], P[2], P[3]]), col = on ? 0x00e5ff : hot ? 0xffb300 : 0x5ab0ff;
        const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: on || hot ? 0.22 : 0.07, side: THREE.DoubleSide, depthWrite: false }));
        m.userData = { ref, F };
        const l = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(P), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.6 }));
        const t = label(name, on ? "#00E5FF" : hot ? "#FFB300" : "#8CC0F0", R * 0.42); t.position.set(...fromFrame(F, u - R + R * 0.23, v + R - R * 0.05));
        l.userData.edge = t.userData.edge = m.userData.edge = new THREE.Vector3(...F.n);
        planeG.add(m, l, t);
      }
      if (s.plane3d) { // the plane that the value being typed would give
        const F = s.plane3d, [u, v] = toFrame(F, b.isEmpty() ? [0, 0, 0] : b.getCenter(new THREE.Vector3()).toArray()), P = [[-R, -R], [R, -R], [R, R], [-R, R]].map(([x, y]) => new THREE.Vector3(...fromFrame(F, u + x, v + y)));
        planeG.add(new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([P[0], P[1], P[2], P[0], P[2], P[3]]), new THREE.MeshBasicMaterial({ color: 0xffb300, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false })), new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(P), new THREE.LineBasicMaterial({ color: 0xffb300 })));
      }
      for (const f of s.doc.features) { // reference axes
        const A = f.type === "axis" && !f.suppressed && s.axes[f.id], ref = { ax: f.id }, on = s.selectedFeature === f.id || s.pick3d.some((q) => sameRef(q.ref, ref)), hot = s.hover3d && sameRef(s.hover3d.ref, ref);
        if (!A || (!on && !s.showPlanes && !(s.prompt?.kind === "pick" && s.prompt.accept.some((k) => k === "axis" || k === "line")))) continue;
        const o = new THREE.Vector3(...A.o), n = new THREE.Vector3(...A.n), mid = b.getCenter(new THREE.Vector3()), k = n.dot(mid.sub(o)), col = on ? 0x00e5ff : hot ? 0xffb300 : 0xff9f0a, at = (d) => o.clone().addScaledVector(n, k + d);
        const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([at(-R), at(R)]), new THREE.LineDashedMaterial({ color: col, dashSize: R / 12, gapSize: R / 30 })), t = label(f.name, on ? "#00E5FF" : "#FF9F0A", R * 0.42);
        l.computeLineDistances(); l.userData = { ref }; t.position.copy(at(R * 1.03));
        planeG.add(l, t);
      }
      buildRefs(b, R);
    };
    // Points, coordinate systems, the centre of mass and boxes round the model
    const dot = (p, color, mark) => {
      const c = document.createElement("canvas"); c.width = c.height = 64;
      const x = c.getContext("2d"); x.fillStyle = color; x.strokeStyle = "#12161f"; x.lineWidth = 5;
      if (mark) { x.beginPath(); x.arc(32, 32, 26, 0, 7); x.fillStyle = "#ffffff"; x.fill(); x.fillStyle = color; for (const a of [0, Math.PI]) { x.beginPath(); x.moveTo(32, 32); x.arc(32, 32, 26, a, a + Math.PI / 2); x.fill(); } x.strokeStyle = color; x.beginPath(); x.arc(32, 32, 26, 0, 7); x.stroke(); } else { x.beginPath(); x.arc(32, 32, 24, 0, 7); x.fill(); x.stroke(); }
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false, sizeAttenuation: false })), k = mark ? 0.024 : 0.014;
      m.scale.set(k, k, 1); m.position.set(...p); m.renderOrder = 8; return m;
    };
    const buildRefs = (b, R) => {
      const s = getState(), acc = s.prompt?.kind === "pick" ? s.prompt.accept : [];
      for (const f of s.doc.features) {
        const q = !f.suppressed && s.refs3d[f.id], ref = f.type === "csys" ? { plane: f.id } : { pt: f.id }, mine = (x) => x.ref.pt === f.id || x.ref.plane === f.id, on = s.selectedFeature === f.id || s.pick3d.some(mine), hot = s.hover3d && mine(s.hover3d), col = on ? "#00e5ff" : hot ? "#ffb300" : "#ff9f0a";
        if (!q || (!on && !s.showPlanes && !acc.includes("pt") && !acc.includes("plane"))) continue;
        const name = (p, w = R * 0.42, dy = 0.03) => { const t = label(f.name, col, w); t.position.set(p[0], p[1], p[2] + R * dy); planeG.add(t); };
        if (q.p) { planeG.add(dot(q.p, col, q.k === "com")); name([q.p[0] + R * 0.24, q.p[1], q.p[2]]); }
        if (q.at && q.k === "box") {
          const E = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [1, 2, 4].filter((k) => !(i & k)).flatMap((k) => [q.at[i], q.at[i | k]])).map((p) => new THREE.Vector3(...p)), l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(E), new THREE.LineDashedMaterial({ color: col, dashSize: R / 24, gapSize: R / 48 }));
          l.computeLineDistances(); planeG.add(l);
          if (on) q.size.forEach((v, i) => { const t = label(`${+v.toFixed(2)} mm`, "#ffd27a", R * 0.34), e = [q.at[0], q.at[1 << i]]; t.position.set(...[0, 1, 2].map((k) => (e[0][k] + e[1][k]) / 2)); planeG.add(t); }); else name(q.at[4]);
        }
        const F = q.k === "csys" && s.frames[f.id];
        if (F) {
          const L = R * 0.2, o = new THREE.Vector3(...F.o), hue = on || hot ? [col, col, col] : ["#ff5a52", "#30d158", "#5ab0ff"];
          [F.x, F.y, F.n].forEach((v, i) => { const e = o.clone().addScaledVector(new THREE.Vector3(...v), L), l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([o, e]), new THREE.LineBasicMaterial({ color: hue[i], depthTest: false })), t = label("XYZ"[i], hue[i], R * 0.3); l.renderOrder = 8; t.material.depthTest = false; t.position.copy(o).addScaledVector(new THREE.Vector3(...v), L * 1.1); t.position.x += R * 0.12; planeG.add(l, t); });
          const P = [[0, 0], [L, 0], [L, L], [0, L]].map(([u, v]) => new THREE.Vector3(...fromFrame(F, u * 0.7, v * 0.7))), m = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([P[0], P[1], P[2], P[0], P[2], P[3]]), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: on || hot ? 0.4 : 0.2, side: THREE.DoubleSide, depthWrite: false }));
          m.userData = { ref, F }; planeG.add(m, dot(F.o, col)); name(F.o, R * 0.42, -0.04);
        }
      }
    };
    const label = (text, color, w) => {
      const c = document.createElement("canvas"); c.width = 256; c.height = 40;
      const x = c.getContext("2d"); x.font = '600 26px "IBM Plex Sans", sans-serif'; x.fillStyle = color; x.fillText(text, 4, 29, 248);
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); m.scale.set(w, (w * 40) / 256, 1); return m;
    };

    const buildSketch = () => {
      clear(sketchG);
      const s = getState(), sel = new Set(s.selection);
      // sketches of the model, on their planes: shown until a feature uses them, and while one is asked for
      const F = s.doc.features, picking = s.prompt?.kind === "pick" && s.prompt.accept.some((k) => ["sketch", "axis", "line", "path"].includes(k)), drawn = F.some((f) => f.type === "sketch" || CURVES.has(f.type)), used = new Set(drawn ? F.flatMap((f) => needs(f, F)) : []);
      for (const f of F) {
        const fr = s.frames[f.id], on = s.selectedFeature === f.id || s.pick3d.some((q) => q.ref.sketch === f.id), hot = s.hover3d?.ref.sketch === f.id;
        if (f.type !== "sketch" || f.suppressed || !fr || !f.params.ents || (used.has(f.id) && !on && !picking)) continue;
        const at = (p, w = 0) => new THREE.Vector3(...fromFrame(fr, p[0], p[1], w));
        for (const q of sketchLines(f.params.ents)) {
          const one = hot && s.hover3d.ref.line === q.id;
          const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(q.pts.map((p) => at(p))), new THREE.LineBasicMaterial({ color: one || (hot && !s.hover3d.ref.line) ? 0xffb300 : on ? 0x00e5ff : q.guide ? 0x64d2ff : 0x5ab0ff, transparent: q.guide, opacity: q.guide ? 0.6 : 1 }));
          l.userData = { sketch: f.id, line: q.id, straight: q.pts.length === 2 };
          sketchG.add(l);
        }
        for (const a of areasOf(f.params.ents)) {
          const shape = new THREE.Shape(a.outer.map((p) => new THREE.Vector2(...p))); shape.holes = a.holes.map((h) => new THREE.Path(h.map((p) => new THREE.Vector2(...p))));
          const g = new THREE.ShapeGeometry(shape), P = g.attributes.position;
          for (let i = 0; i < P.count; i++) P.setXYZ(i, ...at([P.getX(i), P.getY(i)]).toArray());
          const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: hot ? 0xffb300 : on ? 0x00e5ff : 0x5ab0ff, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
          m.userData = { sketch: f.id };
          sketchG.add(m);
        }
      }
      for (const f of F) {
        const P = CURVES.has(f.type) && !f.suppressed && s.paths[f.id], on = s.selectedFeature === f.id || s.pick3d.some((q) => q.ref.sketch === f.id);
        if (!P || (used.has(f.id) && !on && !(s.prompt?.kind === "pick" && s.prompt.accept.includes("path")))) continue;
        const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(P.map((p) => new THREE.Vector3(...p))), new THREE.LineBasicMaterial({ color: s.hover3d?.ref.sketch === f.id ? 0xffb300 : on ? 0x00e5ff : 0x5ab0ff }));
        l.userData = { sketch: f.id, path: 1 };
        sketchG.add(l);
      }
      const T = s.prompt?.trail;
      if (T?.length) { // points of a line in space given so far
        sketchG.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(T.map((p) => new THREE.Vector3(...p))), new THREE.LineBasicMaterial({ color: 0x00e5ff, depthTest: false })));
        sketchG.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(T.map((p) => new THREE.Vector3(...p))), new THREE.PointsMaterial({ color: 0xffb300, size: 7, sizeAttenuation: false, depthTest: false })));
      }
      for (const e of modelEnts(s.doc)) {
        if (!SKETCH.has(e.type) || layerOf(s.doc, e.layer).on === false) continue;
        const pts = samplePts(e).map((p) => new THREE.Vector3(p[0], p[1], 0.02));
        const g = new THREE.BufferGeometry().setFromPoints(pts);
        const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: sel.has(e.id) ? 0x5ab0ff : entColor(s.doc, e) }));
        l.userData.ent = e.id;
        sketchG.add(l);
      }
    };

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      renderer.setSize(w, h);
      camera.aspect = w / Math.max(h, 1);
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(() => { resize(); wake(); }); ro.observe(el); resize();

    const modelBox = () => { const b = new THREE.Box3(); getState().bodies.forEach((q) => { b.expandByPoint(new THREE.Vector3(...q.bbox.slice(0, 3))); b.expandByPoint(new THREE.Vector3(...q.bbox.slice(3))); }); return b.isEmpty() ? new THREE.Box3(new THREE.Vector3(-40, -40, -40), new THREE.Vector3(40, 40, 40)) : b; };
    // The room for the realistic view, or back to the working view
    const furnish = () => {
      const s = getState(), real = s.visual === "real";
      sky.visible = sun.visible = !real; grid.visible = axes.visible = !real; planeG.visible = sketchG.visible = !real || !!s.prompt; markG.visible = !real || !s.lookPanel;
      if (real) { const b = room([meshG]); studio.show(s.doc, b.isEmpty() ? modelBox() : b); } else studio.hide();
    };
    const box0 = () => { const b = modelBox(); for (const f of getState().doc.features) if (f.type === "mesh" && !f.suppressed) { const P = f.params.positions; for (let i = 0; i < P.length; i += 9) b.expandByPoint(new THREE.Vector3(P[i], P[i + 1], P[i + 2])); } return b; };
    // The room that the bodies take where they are shown now, and these groups
    const room = (groups) => {
      const b = new THREE.Box3(), q = new THREE.Box3();
      for (const x of getState().bodies) { q.min.fromArray(x.bbox); q.max.fromArray(x.bbox, 3); const m = moves.get(x.id.split("/")[0]); if (m) q.applyMatrix4(m); b.union(q); }
      groups.forEach((g) => g.children.length && b.expandByObject(g));
      return b;
    };
    const box = () => {
      const b = room([meshG, sketchG]);
      return b.isEmpty() ? new THREE.Box3(new THREE.Vector3(-50, -50, 0), new THREE.Vector3(50, 50, 50)) : b;
    };
    // How far away a thing of this size fills most of the picture; deep: how far its front stands before its middle
    const reach = (w, h, deep) => Math.max(h, w / camera.aspect, 1e-3) / 0.85 / 2 / Math.tan((camera.fov * Math.PI) / 360) + deep;
    // ---------- turning to a sketch and back ----------
    let flight = null;
    const stop = () => { if (!flight) return; flight = null; planeG.visible = true; controls.enabled = true; if (getState().turning) setState({ turning: false }); };
    const swing = (to) => {
      stop();
      const aim = (p, t, u) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(p, t, u)), P = new THREE.Vector3(...to.p), T = new THREE.Vector3(...to.t), U = new THREE.Vector3(...to.u);
      flight = { at: performance.now(), q0: camera.quaternion.clone(), q1: aim(P, T, U), t0: controls.target.clone(), t1: T, d0: camera.position.distanceTo(controls.target), d1: P.distanceTo(T), to };
      controls.enabled = false;
      setTimeout(() => flight && flight.to === to && land(), 600); // also when no pictures are drawn
    };
    const land = () => { const { to } = flight; goto(to); stop(); };
    const turning = () => {
      const k = Math.min(1, (performance.now() - flight.at) / 300), e = k * k * (3 - 2 * k);
      if (k >= 1) return land();
      camera.quaternion.slerpQuaternions(flight.q0, flight.q1, e);
      const t = flight.t0.clone().lerp(flight.t1, e), d = flight.d0 * (flight.d1 / flight.d0) ** e;
      camera.position.copy(t).addScaledVector(new THREE.Vector3(0, 0, 1).applyQuaternion(camera.quaternion), d); camera.updateMatrixWorld();
    };
    // Square onto a frame, with the model filling the picture
    const facing = (F) => {
      const b = modelBox(), n = new THREE.Vector3(...F.n), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) toFrame(F, [x, y, z]).forEach((v, i) => { lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v); });
      const t = fromFrame(F, (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2);
      return { t, u: F.y, p: new THREE.Vector3(...t).addScaledVector(n, reach(hi[0] - lo[0], hi[1] - lo[1], Math.max(0, hi[2]))).toArray() };
    };
    let left = null; // the sketch that was turned to, and how the model was seen before
    const square = (F) => { left = { F, was: lookingAt(camera, controls) }; setState({ turning: true }); planeG.visible = false; const to = facing(F); swing(to); planeG.visible = false; };
    const leave = () => {
      const { F } = left; let { was } = left;
      left = null;
      const at = facing(F), n = new THREE.Vector3(...F.n);
      if (Math.abs(new THREE.Vector3(...was.p).sub(new THREE.Vector3(...was.t)).normalize().dot(n)) > 0.999) was = null;
      if (!was) { setView(VIEWS.iso); was = lookingAt(camera, controls); }
      goto(at); swing(was);
    };
    // A square view with nothing built yet chooses its plane, so that a sketch can start on it at once
    const chosen = (v) => {
      const s = getState();
      if (!VIEWS[v] || s.prompt || s.mode !== "3d" || s.doc.space) return;
      if (FACING[v] && !s.bodies.length && !s.doc.features.some((f) => f.type === "mesh")) setState({ pick3d: [{ ref: { std: FACING[v] }, flat: true, frame: STD_FRAMES[FACING[v]] }], selectedFeature: null });
      else if (s.pick3d.length === 1 && s.pick3d[0].ref.std && !s.pick3d[0].p) setState({ pick3d: [] });
    };
    const setView = (dir) => {
      const b = box(), c = b.getCenter(new THREE.Vector3()), r = b.getSize(new THREE.Vector3()).length() || 100;
      const d = new THREE.Vector3(...dir).normalize();
      camera.up.set(0, 0, 1);
      if (Math.abs(d.z) > 0.99) camera.up.set(0, d.z > 0 ? 1 : -1, 0);
      stop();
      let far = r * 2.2;
      if (Math.max(...d.toArray().map(Math.abs)) > 0.999) { // square onto a plane: it fills the picture
        const s = getState(), size = modelBox().getSize(new THREE.Vector3()), none = !s.bodies.length && !meshG.children.length, R = size.length() * 1.24, side = new THREE.Vector3().crossVectors(camera.up, d);
        if (none) { if (sketchG.children.length === 0) c.set(0, 0, 0); far = reach(R, R, 0); } else { const b2 = box().getSize(new THREE.Vector3()), along = (a) => Math.abs(a.x) * b2.x + Math.abs(a.y) * b2.y + Math.abs(a.z) * b2.z; far = reach(along(side), along(camera.up), along(d) / 2); }
      }
      camera.position.copy(c).addScaledVector(d, far);
      controls.target.copy(c);
      camera.updateProjectionMatrix();
      controls.update();
    };
    const overlay = makeOverlay(over.current, camera, controls);
    const goto = (c) => { camera.position.set(...c.p); camera.up.set(...c.u); controls.target.set(...c.t); controls.update(); wake(); };
    runtime.view3d = { square, pickView: (v) => { setView(VIEWS[v]); chosen(v); }, picture: (w, h, n, tick, fit) => { busy = true; const b = box0(), P = []; for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) P.push([x, y, z]); return studio.picture(getState().doc, w, h, n, tick, fit && P).finally(() => { busy = false; }); }, snapshot: () => snapshot(), overlay, goto, camera: () => lookingAt(camera, controls), setView: (v) => setView(VIEWS[v] || v), shot: () => shot(), look: (p) => { const to = new THREE.Vector3(...p), d = camera.position.clone().sub(controls.target); controls.target.copy(to); camera.position.copy(to).add(d); controls.update(); }, fit: () => setView(camera.position.clone().sub(controls.target).normalize().toArray()) };
    // the result alone on white, for the report
    const shot = () => {
      sync(); results.rest();
      const back = scene.background;
      grid.visible = axes.visible = false; scene.background = null; renderer.setClearColor(0xffffff); renderer.render(scene, camera);
      const src = renderer.domElement.toDataURL("image/jpeg", 0.92);
      grid.visible = axes.visible = true; scene.background = back; renderer.setClearColor(0x12161f);
      return src;
    };

    const hits = (ev, groups) => {
      const r = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
      ray.params.Line.threshold = camera.position.distanceTo(controls.target) / 250;
      return { list: ray.intersectObjects(groups, true).filter((h) => !cut || !h.object.userData.b || cut.distanceToPoint(h.point) >= -1e-6), ray: ray.ray };
    };

    // What of the model lies under the cursor, of the kinds asked for; an edge wins over the face behind it.
    const pickAt = (ev, accept) => {
      if (accept.includes("area")) { const h = hits(ev, [cellG]).list[0]; return h ? { ref: { area: h.object.userData.area } } : null; }
      const { list } = hits(ev, [bodiesG, sketchG, planeG]), tol = pixel() * 7, out = [];
      const solid = list.find((h) => h.object.isMesh && h.object.userData.b), near = solid ? solid.distance : Infinity;
      if (accept.includes("pt")) { const c = pointNear(ev); if (c) return c; }
      if (accept.includes("corner")) { const c = cornerAt(ev, true); if (c) return c; }
      const straight = accept.includes("axis") || accept.includes("line");
      if (accept.includes("edge") || straight) {
        const L = list.filter((h) => h.object.isLineSegments && h.object.userData.b && h.distance < near + tol * 3).map((h) => { const o = h.object.userData.b, i = h.index / 2, q = o.edgeGroups?.find((g) => i >= g.s && i < g.s + g.c); return q && { q, o, h, off: h.distanceToRay ?? hitGap(h) }; }).filter(Boolean).sort((a, b) => a.off - b.off);
        if (L[0]) { const { q, o, h } = L[0]; out.push({ ref: { e: q.e, i: q.i, n: q.n, p: q.p }, shape: q.t, l: q.l, r: q.r, ax: q.ax, body: o.id, p: h.point.toArray() }); }
      }
      const sk = list.filter((h) => h.object.userData.sketch && h.distance < near + tol * 3), line = sk.find((h) => h.object.isLine);
      if (line && straight && line.object.userData.straight) out.push({ ref: { sketch: line.object.userData.sketch, line: line.object.userData.line } });
      const axl = straight && list.find((h) => h.object.isLine && h.object.userData.ref?.ax);
      if (axl) out.push({ ref: axl.object.userData.ref });
      if (sk[0] && (accept.includes("sketch") || accept.includes("path"))) { const u = (line || sk[0]).object.userData; out.push({ ref: { sketch: u.sketch, ...(u.path ? { path: 1 } : {}) } }); }
      const face = solid?.object.userData.b.faces?.find((f) => solid.faceIndex * 3 >= f.s && solid.faceIndex * 3 < f.s + f.c);
      if (face) {
        const q = { flat: face.t === "plane", round: face.t === "cylinder" || face.t === "cone", r: face.r, frame: face.fr, ax: face.ax, kind: face.t, body: solid.object.userData.body, p: solid.point.toArray(), nrm: outward(solid) };
        out.push(accept.includes("feature") ? { ...q, ref: { feature: face.f.split("/")[0] } } : { ...q, ref: { f: face.f, i: face.i, n: face.n, p: face.p } });
      }
      const pl = list.find((h) => h.object.isMesh && h.object.userData.ref);
      if (pl) out.push({ ref: pl.object.userData.ref, flat: true, frame: pl.object.userData.F, p: pl.point.toArray() });
      return out.find((q) => fits(q, accept)) || null;
    };
    // The side of the surface that was hit, from the normals the server gave
    const outward = (h) => { const N = h.object.geometry.attributes.normal, n = new THREE.Vector3(); [h.face.a, h.face.b, h.face.c].forEach((i) => n.add(new THREE.Vector3().fromBufferAttribute(N, i))); return n.transformDirection(h.object.matrixWorld).toArray(); };
    const hitGap = (h) => ray.ray.distanceToPoint(h.point);
    // Whether nothing of the model stands before a place
    const inSight = (p) => { const v = new THREE.Vector3(...p), d = v.clone().sub(camera.position), l = d.length(), was = ray.ray.clone(); ray.ray.set(camera.position, d.normalize()); const h = ray.intersectObjects(bodiesG.children.filter((m) => m.isMesh), false)[0]; ray.ray.copy(was); return !h || h.distance > l - 1e-3 * l; };
    // A reference point close to the cursor
    const pointNear = (ev) => {
      const r = renderer.domElement.getBoundingClientRect(), s = getState(), L = s.doc.features.map((f) => [f, !f.suppressed && (s.refs3d[f.id]?.p || (f.type === "csys" && s.frames[f.id]?.o))]).filter(([, p]) => p).map(([f, p]) => { const q = new THREE.Vector3(...p).project(camera); return { off: Math.hypot(((q.x + 1) / 2) * r.width - (ev.clientX - r.left), ((1 - q.y) / 2) * r.height - (ev.clientY - r.top)), f, p }; }).sort((a, b) => a.off - b.off);
      return L[0]?.off < 11 ? { ref: { pt: L[0].f.id }, p: [...L[0].p] } : null;
    };
    // A corner of the model close to the cursor
    const cornerAt = (ev, named) => {
      const r = renderer.domElement.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
      let best = null, off = 10;
      const v = new THREE.Vector3(), close = ({ bbox: c }) => { // whether the cursor is on the picture of the box
        let l = Infinity, t = Infinity, w = -Infinity, h = -Infinity;
        for (let i = 0; i < 8; i++) { v.set(c[i & 1 ? 3 : 0], c[i & 2 ? 4 : 1], c[i & 4 ? 5 : 2]).project(camera); if (v.z > 1) return true; const px = ((v.x + 1) / 2) * r.width, py = ((1 - v.y) / 2) * r.height; l = Math.min(l, px); w = Math.max(w, px); t = Math.min(t, py); h = Math.max(h, py); }
        return x > l - 10 && x < w + 10 && y > t - 10 && y < h + 10;
      };
      for (const b of getState().bodies) if (close(b)) for (const g of b.edgeGroups || []) for (const p of [b.edges.slice(g.s * 6, g.s * 6 + 3), b.edges.slice((g.s + g.c) * 6 - 3, (g.s + g.c) * 6)]) {
        const q = new THREE.Vector3(...p).project(camera), d = Math.hypot(((q.x + 1) / 2) * r.width - x, ((1 - q.y) / 2) * r.height - y);
        if (q.z < 1 && d < off - 1e-6 && (!named || inSight(p))) { const c = named ? cornerRef(b, g, p) : p; if (c) { off = d; best = c; } }
      }
      return named ? best : best && [...best];
    };
    const IDLE = ["edge", "face", "plane", "sketch"];
    const toggle = (L, q) => (L.some((x) => sameRef(x.ref, q.ref) && x.ref.feature === q.ref.feature) ? L.filter((x) => !(sameRef(x.ref, q.ref) && x.ref.feature === q.ref.feature)) : [...L, q]);

    let down = null;
    // ---------- a component moved with the mouse, as far as its mates let it ----------
    let hold = null;
    const grab = (ev) => {
      const s = getState();
      if (ev.button !== 0 || !(s.prompt?.kind === "move3d" || (!s.prompt && ev.altKey)) || s.explode) return false;
      const h = hits(ev, [bodiesG, meshG]).list.find((x) => x.object.isMesh && x.object.userData.body), f = h && isComp(h.object.userData.body);
      if (!f) return false;
      if (f.params.fixed) { log(`${f.name} sabit. Önce SABITLE ile serbest bırakın`, "warn"); return true; }
      hold = { c: f.id, p: moveBy(inverse(f.params.m || ONE), h.point.toArray()), at: h.point.clone(), plane: new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()), h.point), x: ev.clientX, y: ev.clientY, doc: s.doc, start: s.doc };
      controls.enabled = false; renderer.domElement.setPointerCapture?.(ev.pointerId);
      setState({ selectedFeature: f.id, hover3d: null, pick3d: [] });
      return true;
    };
    const haul = (ev) => {
      const s = getState();
      let q;
      if (ev.shiftKey) {
        const dx = (ev.clientX - hold.x) * 0.01, dy = (ev.clientY - hold.y) * 0.01, R = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), U = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
        q = pullTo(hold.doc, s.mates, { c: hold.c, p: hold.p, turn: U.multiplyScalar(dx).add(R.multiplyScalar(dy)).toArray() });
      } else { hits(ev, []); const to = ray.ray.intersectPlane(hold.plane, new THREE.Vector3()); if (!to) return; q = pullTo(hold.doc, s.mates, { c: hold.c, p: hold.p, to: to.toArray() }); }
      hold.x = ev.clientX; hold.y = ev.clientY;
      if (!q.size) return;
      hold.doc = withPlaces(hold.doc, q);
      const now = placesOf(hold.doc);
      setState({ live: new Map([...now].filter(([c]) => s.built?.has(c)).map(([c, { m }]) => [c, mul(m, inverse(s.built.get(c).m))])) });
    };
    const drop = () => {
      const { doc, start } = hold, now = placesOf(doc);
      hold = null; controls.enabled = true;
      if (doc !== start) commit((d) => withPlaces(d, new Map([...now].map(([c, q]) => [c, q.m]))));
    };
    // ---------- sizes, tolerances and marks over the picture ----------
    const spot = (ev) => { const q = renderer.domElement.getBoundingClientRect(); return [ev.clientX - q.left, ev.clientY - q.top]; };
    let slide = null;
    const seize = (ev) => { slide.x = ev.clientX; slide.y = ev.clientY; controls.enabled = false; renderer.domElement.setPointerCapture?.(ev.pointerId); return true; };
    const startSlide = (ev) => {
      const s = getState(), M = s.markup, [x, y] = spot(ev);
      if (ev.button !== 0) return false;
      if (M?.tool === "erase") { const id = markAt(x, y, overlay.at, overlay.size()[1]); if (id) dropMark(id); return true; }
      if (M?.tool) { const p = overlay.beside(x, y, controls.target.toArray()); slide = { mark: { k: M.tool, color: M.color, pts: [p] } }; return seize(ev); }
      const id = (!s.prompt || s.prompt.kind === "pmi") && overlay.hit(x, y);
      if (!id) { if (s.selPmi && !s.prompt) setState({ selPmi: null }); return false; }
      if (s.prompt) { respond({ type: "pmi", id }); return true; }
      setState({ selPmi: id, selectedFeature: null, selectedBody: null, pick3d: [] });
      slide = { id, e: s.doc.pmi.find((e) => e.id === id) };
      return seize(ev);
    };
    const doSlide = (ev) => {
      const [x, y] = spot(ev);
      if (slide.id) { if (Math.hypot(ev.clientX - slide.x, ev.clientY - slide.y) > 3 || slide.at) { slide.at = overlay.beside(x, y, slide.e.at); setState((s) => ({ doc: { ...s.doc, pmi: s.doc.pmi.map((e) => (e.id === slide.id ? { ...e, at: slide.at } : e)) } })); } return; }
      const p = overlay.beside(x, y, controls.target.toArray()), m = slide.mark;
      m.pts = m.k === "pen" ? [...m.pts, p] : [m.pts[0], p];
      setState((s) => ({ markup: { ...s.markup, now: { ...m } } }));
    };
    const endSlide = (ev) => {
      const q = slide, far = Math.hypot(ev.clientX - q.x, ev.clientY - q.y);
      slide = null; controls.enabled = true;
      if (q.id) { if (q.at) { setState((s) => ({ doc: { ...s.doc, pmi: s.doc.pmi.map((e) => (e.id === q.id ? q.e : e)) } })); changePmi(q.id, { at: q.at }); } return; }
      setState((s) => ({ markup: { ...s.markup, now: null } }));
      if (q.mark.k === "note") { const id = addMark({ ...q.mark, text: "…" }), [x, y] = spot(ev); setState((s) => ({ markup: { ...s.markup, edit: { id, x, y } } })); }
      else if (far > 4 || q.mark.pts.length > 4) addMark(q.mark);
    };
    const onDown = (ev) => { if (startSlide(ev)) { down = null; return; } down = grab(ev) ? null : [ev.clientX, ev.clientY]; };
    const onUp = (ev) => {
      if (slide) return endSlide(ev);
      if (hold) return drop();
      if (!down || ev.button !== 0 || Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) > 4) return;
      down = null;
      const s = getState(), pr = s.prompt;
      if (pr?.kind === "probe") { hits(ev, []); const node = results.hit(ray); if (node != null) respond({ type: "probe", node }); return; }
      if (results.group.visible) return;
      if (pr?.drag) { const v = pullAt(ev, pr.drag); if (v) respond({ type: "number", v }); return; }
      if (pr?.kind === "place3d") return respond({ type: "point3d", p: overlay.beside(...spot(ev), pr.from) });
      if (pr?.kind === "pick") {
        const q = pickAt(ev, pr.accept);
        if (!q) return;
        return pr.multi ? setState({ pick3d: toggle(s.pick3d, q) }) : respond({ type: "pick", picks: [q] });
      }
      if (pr?.kind === "select" || (!pr && s.mode === "3d" && ev.altKey)) {
        const h = hits(ev, [sketchG]).list[0];
        if (h) { const id = h.object.userData.ent; setState({ selection: s.selection.includes(id) ? s.selection.filter((x) => x !== id) : [...s.selection, id] }); }
        return;
      }
      if (pr?.kind === "point3d" || pr?.kind === "point" || pr?.kind === "dist") {
        const near = pr.trail && cornerAt(ev);
        if (near) return respond({ type: "point3d", p: near });
        const { list, ray: rr } = hits(ev, [bodiesG, meshG]);
        const h = list.find((x) => x.object.isMesh);
        if (h && pr.kind === "point3d") {
          const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
          return respond({ type: "point3d", p: h.point.toArray().map((v) => +v.toFixed(4)), n: n.toArray().map((v) => +v.toFixed(6)), body: h.object.userData.body });
        }
        const g = rr.intersectPlane(pr.base3 ? new THREE.Plane(new THREE.Vector3(0, 0, 1), -pr.base3[2]) : ground, new THREE.Vector3());
        if (!g) return;
        if (pr.base3) return respond({ type: "point3d", p: [+g.x.toFixed(2), +g.y.toFixed(2), pr.base3[2]] });
        const p = [+g.x.toFixed(4), +g.y.toFixed(4)];
        return respond(pr.kind === "point3d" ? { type: "point3d", p: [...p, 0] } : { type: "point", p });
      }
      const h = hits(ev, [bodiesG, meshG]).list.find((x) => x.object.userData.body);
      const id = h?.object.userData.body || null;
      if (pr?.kind === "body") { if (id) respond({ type: "body", id }); return; }
      if (pr) return;
      endEdit();
      const q = pickAt(ev, IDLE), more = ev.ctrlKey || ev.shiftKey;
      if (!q) return setState(id ? { selectedBody: id, selectedFeature: id, pick3d: [] } : { selectedBody: null, selectedFeature: null, pick3d: [] });
      const own = q.ref.sketch || q.ref.plane || q.ref.f?.split("/")[0] || null, known = s.doc.features.some((f) => f.id === own);
      setState({ pick3d: more ? toggle(s.pick3d, q) : [q], selectedBody: null, selectedFeature: known ? own : more ? s.selectedFeature : null });
    };
    const onDbl = (ev) => { if (isActive() || results.group.visible) return; if (!getState().markup && overlay.hit(...spot(ev))) { run("PMIEDIT"); return; } const q = pickAt(ev, ["sketch"]); if (q) return openSketch(q.ref.sketch); const h = hits(ev, [bodiesG]).list.find((x) => x.object.isMesh), f = h && isComp(h.object.userData.body); if (f) return void enterPart(f.params.part); const p = h && pickAt(ev, ["face"]), own = p?.ref.f.split("/")[0]; if (own && getState().doc.features.some((x) => x.id === own)) editFeature(own); };
    let moved = 0;
    const onHover = (ev) => {
      if (ev.buttons || Date.now() - moved < 30 || results.group.visible) return;
      moved = Date.now();
      const s = getState(), pr = s.prompt, q = !pr ? pickAt(ev, IDLE) : pr.kind === "pick" ? pickAt(ev, pr.accept) : null, h = q && (q.ref.feature ? null : { ref: q.ref });
      if (h ? !s.hover3d || !sameRef(h.ref, s.hover3d.ref) : s.hover3d) setState({ hover3d: h });
    };
    const onMove = (ev) => {
      if (slide) return doSlide(ev);
      if (hold) return haul(ev);
      const pl = getState().prompt;
      if (pl?.kind === "place3d" && !ev.buttons) { setState({ draft3d: pl.preview(overlay.beside(...spot(ev), pl.from)) }); return; }
      const pull = !ev.buttons && getState().prompt?.drag;
      if (pull) { const v = pullAt(ev, pull); if (v !== getState().drag3d) setState({ drag3d: v }); }
      onHover(ev);
      const r = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
      const g = ray.ray.intersectPlane(ground, new THREE.Vector3());
      if (g) setCursor([g.x, g.y]);
    };
    const onCtx = (ev) => { ev.preventDefault(); if (down && Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) < 4 && getState().prompt) submitText(""); };
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointerup", onUp);
    renderer.domElement.addEventListener("pointermove", onMove);
    renderer.domElement.addEventListener("contextmenu", onCtx);
    renderer.domElement.addEventListener("dblclick", onDbl);

    let raf, busy = false;
    const clock = new THREE.Clock();
    // What is seen now with its sizes and marks, twice as fine
    const snapshot = async () => {
      const [w, h] = overlay.size(), k = renderer.getPixelRatio(), c = document.createElement("canvas"), top = document.createElement("canvas"), x = c.getContext("2d");
      c.width = top.width = w * 2; c.height = top.height = h * 2;
      renderer.setPixelRatio(2); renderer.render(scene, camera); x.drawImage(renderer.domElement, 0, 0, c.width, c.height); renderer.setPixelRatio(k);
      overlay.paint(top.getContext("2d"), 2); overlay.again(); x.drawImage(top, 0, 0);
      return new Promise((f) => c.toBlob(f, "image/png"));
    };
    // Pictures are drawn while something moves or changes, and now and then in between
    let awake = 0, drawn = 0, due = true, calm = 0, cost = 0, timing = false; // cost: how long the last picture took, in ms
    const wake = () => { awake = performance.now() + 400; due = true; };
    controls.addEventListener("change", () => {
      wake();
      const far = camera.position.distanceTo(controls.target);
      if (motion.p.distanceTo(camera.position) + motion.t.distanceTo(controls.target) > far * 2e-3) { motion.p.copy(camera.position); motion.t.copy(controls.target); motion.at = performance.now(); } // the last glide to rest is no movement
    });
    ["pointerdown", "pointerup", "wheel"].forEach((k) => renderer.domElement.addEventListener(k, wake, { passive: true }));
    // A model that this computer cannot turn smoothly is shown with less detail while it turns, and whole when it rests
    const motion = { at: 0, less: 0, on: 0, last: 0, cut: 0, slow: [], p: new THREE.Vector3(), t: new THREE.Vector3() };
    const crate = new THREE.BoxGeometry(1, 1, 1);
    let crates = null; // boxes that stand for the small parts
    const thin = (n) => {
      if (n === motion.on && !n) return;
      motion.on = n;
      if (crates) { scene.remove(crates); crates.dispose(); crates.material.dispose(); crates = null; }
      if (!n) { for (const { m, l } of made.values()) m.layers.mask = l.layers.mask = 1; return; }
      const v = new THREE.Vector3(), size = new THREE.Vector3(), at = new THREE.Matrix4(), ways = [];
      for (const q of made.values()) { const g = q.m.geometry, o = g.boundingSphere, far = Math.max(1e-6, v.copy(o.center).applyMatrix4(q.m.matrixWorld).distanceTo(camera.position)); ways.push([o.radius / far, g.index.count / 3, q]); }
      ways.sort((a, b) => b[0] - a[0]);
      let left = [0, 1e6, 3e5, 1e5][n]; // triangles that are still drawn, the largest parts in the picture first
      const small = [];
      ways.forEach(([, tris, { m, l }], i) => {
        const whole = i < 3 || left > 0;
        left -= tris;
        m.layers.mask = whole ? 1 : 0; l.layers.mask = whole && n < 2 ? 1 : 0;
        if (!whole && m.visible && !Array.isArray(m.material) && m.material !== GHOST) small.push(m);
      });
      if (!small.length || !bodiesG.visible) return;
      crates = new THREE.InstancedMesh(crate, new THREE.MeshStandardMaterial({ metalness: 0.25, roughness: 0.55, clippingPlanes: cut ? [cut] : null }), small.length);
      small.forEach((m, i) => { const q = m.geometry.boundingBox; at.makeScale(...q.getSize(size).toArray().map((x) => Math.max(x, 1e-3))).setPosition(q.getCenter(v)); crates.setMatrixAt(i, at.premultiply(m.matrixWorld)); crates.setColorAt(i, m.material.color); });
      crates.frustumCulled = false;
      scene.add(crates);
    };
    const paced = (now) => {
      const moving = now - motion.at < 250;
      if (moving && motion.last) {
        motion.slow.push(now - motion.last);
        if (motion.slow.length >= 4) { const t = motion.slow.sort((a, b) => a - b)[2]; motion.slow = []; if (t > 45 && motion.less < 3) motion.less++; else if (t < 14 && motion.less) motion.less--; }
      } else motion.slow = [];
      motion.last = moving ? now : 0;
      const n = moving ? motion.less : 0;
      if (n !== motion.on || (n && now - motion.cut > 300)) { thin(n); motion.cut = now; }
    };
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (busy || (getState().mode !== "3d" && !flight)) return;
      if (flight) turning(); else controls.update();
      const now = performance.now();
      if (timing) { cost = now - drawn; timing = false; }
      const heavy = cost > 60, wanted = heavy ? due && now > calm : now < awake; // a heavy picture is drawn once for a change, and not for every face the cursor passes
      if (!flight && !wanted && now - drawn < Math.max(500, 20 * cost) && !motion.on && !results.group.visible && getState().ribbon !== "cam") return;
      drawn = now; due = false; timing = true;
      paced(now);
      const sight = camera.getWorldDirection(new THREE.Vector3());
      for (const o of planeG.children) if (o.userData.edge) o.visible = Math.abs(o.userData.edge.dot(sight)) > 0.02; // a plane seen from its edge is only a line across the picture
       cam.tick(Math.min(0.1, clock.getDelta()));
      const turn = results.group.visible ? results.tick(performance.now()) : null;
      if (turn != null && turn !== getState().sim.view.frame) setResultView({ frame: turn });
      sun.position.copy(camera.position).addScaledVector(camera.up, camera.position.distanceTo(controls.target) * 0.35);
      sun.target.position.copy(controls.target); sun.target.updateMatrixWorld();
      renderer.render(scene, camera);
      overlay.draw();
      cubeRef.current?.sync(camera, controls.target);
    };
    loop();

    let last = {}, unfit = false;
    const sync = () => {
      const s = getState();
      wake();
      if (s.mode !== "3d") return; // caught up with when the 3D view is opened
      const now = { lk: s.doc.looks, pn: s.doc.paint, mt: s.doc.mats, sc: s.doc.scene, lp: s.lookPanel, b: s.bodies, v: s.visual, h: s.hlBodies, sb: s.selectedBody, sf: s.selectedFeature, f: s.doc.features, e: modelEnts(s.doc), s: s.selection, l: s.doc.layers, vr: s.viewReq, zf: s.zoomFit3d, p: s.pick3d, o: s.hover3d, pr: s.prompt, fr: s.frames, sp: s.showPlanes, pa: s.paths, ax: s.axes, p3: s.plane3d, rf: s.refs3d, px: s.pull3d, c: s.cells, d: s.drag3d, lv: s.live, ex: s.explode, pt: s.doc.parts, sec: s.section, an: s.analysis, sv: s.sim.view, sr: s.sim.results, sq: s.sim.probes, su: s.sim.cut, si: s.sim.item, sa: s.sim.active, st: s.doc.studies, rb: s.ribbon };
      const changed = (...k) => k.some((x) => now[x] !== last[x]), first = !last.b?.length && s.bodies.length;
      calm = now.o !== last.o && Object.keys(now).every((k) => k === "o" || now[k] === last[k]) ? performance.now() + 100 : 0;
      if (changed("b", "v", "h", "sb", "f", "pt", "lk", "pn", "mt", "lp")) buildBodies();
      if (changed("b", "v", "h", "sb", "f", "pt", "lv", "ex", "lk", "pn", "mt", "lp")) placeBodies();
      if (changed("b", "v", "f", "lv", "ex", "sc", "pr", "lp")) furnish();
      if (changed("b", "p", "sf", "lv", "ex")) buildMarks();
      if (changed("b", "p", "o", "lv", "ex")) buildHover();
      if (changed("b", "f", "p", "o", "pr", "fr", "sf", "sp", "ax", "rf", "p3")) buildPlanes();
      if (changed("e", "s", "l", "f", "fr", "sf", "p", "o", "pr", "pa")) buildSketch();
      if (changed("c", "p", "o", "fr")) buildCells();
      if (changed("d", "pr", "px")) buildDrag();
      if (changed("sec", "lv", "ex", "pt", "b", "v", "h", "sb", "f", "p", "sf", "o", "lk", "pn", "mt", "lp")) buildSection();
      if (changed("an", "sec", "lv", "ex", "b", "v", "h", "sb", "f", "pt", "lk", "pn", "mt")) buildLook();
      if (changed("sv", "sr", "sq")) results.build(s.sim); else if (changed("su")) results.capped(s.sim.cut);
      if (changed("sec")) results.section(s.section);
      if (changed("sv", "sr", "pr", "rb")) showResults();
      if (changed("b", "st", "si", "sa", "rb", "lv", "ex", "fr")) buildSigns();
      bodiesG.visible = !cam.sync(s) && !results.group.visible;
      if (first) setView([-1, -1, 0.8]);
      if (s.viewReq !== last.vr && s.viewReq) { setView(VIEWS[s.viewReq.v]); const { v } = s.viewReq; setTimeout(() => chosen(v), 0); }
      if (s.zoomFit3d !== last.zf && s.zoomFit3d) unfit = true;
      if (unfit && (!s.doc.features.length || s.builtFor === s.doc.features)) { unfit = false; setTimeout(() => runtime.view3d.fit(), 50); } // what was open before may still be in the picture until then
      last = now;
      if (left && !s.doc.space) leave();
    };
    const unsub = subscribe(sync);
    sync();
    if (!getState().bodies.length) setView([-1, -1, 0.8]);

    return () => {
      cancelAnimationFrame(raf); unsub(); results.drop(); ro.disconnect(); controls.dispose(); renderer.dispose();
      el.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div className="relative h-full w-full bg-[#12161F]">
      <div ref={host} className="absolute inset-0" />
      <canvas ref={over} className="pointer-events-none absolute inset-0 h-full w-full" data-testid="overlay-3d" />
      {drag != null && <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded bg-[#FFB300] px-2 py-0.5 font-mono text-[12px] font-semibold text-black" data-testid="drag-value">{drag} mm</div>}
      <SectionBar />
      <CamBar />
      <AnalysisBar />
      <MarkupBar />
      <LookPanel />
      <OnModel />
      <ResultBar />
      <ViewCube ref={cubeRef} onPick={(v) => runtime.view3d?.pickView(v)} />
      <div className="pointer-events-none absolute bottom-3 left-3 font-mono text-[10px] text-[#5E6877]" data-testid="viewport-hint">
        Sol: döndür · Orta/Sağ: kaydır · Tekerlek: yakınlaştır · Yüz, kenar veya taslağa tıkla: seç · Ctrl: birden çok · Parçaya veya taslağa çift tıkla: ölçülerini düzenle
      </div>
    </div>
  );
};
