import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { getState, setState, subscribe, setCursor, entColor, layerOf, runtime } from "@/cad/store";
import { respond, submitText } from "@/cad/engine";
import { samplePts } from "@/cad/geom";
import { ViewCube } from "./ViewCube";

const VIEWS = {
  top: [0, 0, 1], bottom: [0, 0, -1], front: [0, -1, 0], back: [0, 1, 0], left: [-1, 0, 0], right: [1, 0, 0],
  iso: [-1, -1, 1], iso2: [1, -1, 1],
};
const SKETCH = new Set(["line", "arc", "circle", "polyline", "ellipse", "spline"]);

export const Viewport3D = () => {
  const host = useRef(null);
  const cubeRef = useRef(null);

  useEffect(() => {
    const el = host.current;
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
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
    scene.add(new THREE.HemisphereLight(0xdfe8f5, 0x1a1e27, 1.4));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    scene.add(sun);
    const grid = new THREE.GridHelper(1000, 100, 0x2a3240, 0x1a1f29);
    grid.rotation.x = Math.PI / 2;
    scene.add(grid);
    const axes = new THREE.AxesHelper(40);
    scene.add(axes);
    const bodiesG = new THREE.Group(), sketchG = new THREE.Group(), meshG = new THREE.Group();
    scene.add(bodiesG, sketchG, meshG);
    const ray = new THREE.Raycaster();
    ray.params.Line.threshold = 2;
    const ground = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    const matCache = {};

    const mat = (kind, hl) => {
      const key = kind + hl;
      if (!matCache[key]) {
        matCache[key] = new THREE.MeshStandardMaterial({
          color: hl ? 0x4fc3f7 : kind === "mesh" ? 0xb8a07a : 0x9aa9bd, metalness: 0.25, roughness: 0.55,
          side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
        });
        matCache[key].userData.cached = true;
      }
      return matCache[key];
    };

    const clear = (g) => { while (g.children.length) { const c = g.children.pop(); c.geometry?.dispose(); if (c.material && !c.material.userData.cached) c.material.dispose(); } };

    const buildBodies = () => {
      clear(bodiesG); clear(meshG);
      const s = getState(), hl = new Set([...(s.hlBodies || []), s.selectedBody, ...bodyOfFeature(s)]);
      const wire = s.visual === "wire", edges = s.visual !== "shaded";
      for (const b of s.bodies) {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(b.positions, 3));
        g.setIndex(b.indices);
        g.computeVertexNormals();
        const m = new THREE.Mesh(g, mat("solid", hl.has(b.id)));
        m.userData.body = b.id;
        m.visible = !wire;
        bodiesG.add(m);
        if (edges || wire) {
          const eg = new THREE.BufferGeometry();
          eg.setAttribute("position", new THREE.Float32BufferAttribute(b.edges, 3));
          const l = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: hl.has(b.id) ? 0x00e5ff : wire ? 0xc9d1d9 : 0x0b0d10 }));
          l.userData.body = b.id;
          bodiesG.add(l);
        }
      }
      for (const f of s.doc.features) {
        if (f.type !== "mesh" || f.suppressed) continue;
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(f.params.positions, 3));
        g.computeVertexNormals();
        const m = new THREE.Mesh(g, mat("mesh", hl.has(f.id)));
        m.userData.body = f.id;
        if (wire) m.material = new THREE.MeshBasicMaterial({ wireframe: true, color: 0xc9d1d9 });
        meshG.add(m);
      }
    };
    const bodyOfFeature = (s) => {
      const f = s.doc.features.find((x) => x.id === s.selectedFeature);
      return f ? [f.params?.target || f.id] : [];
    };

    const buildSketch = () => {
      clear(sketchG);
      const s = getState(), sel = new Set(s.selection);
      for (const e of s.doc.entities) {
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
    const ro = new ResizeObserver(resize); ro.observe(el); resize();

    const box = () => {
      const b = new THREE.Box3();
      [bodiesG, meshG, sketchG].forEach((g) => g.children.length && b.expandByObject(g));
      return b.isEmpty() ? new THREE.Box3(new THREE.Vector3(-50, -50, 0), new THREE.Vector3(50, 50, 50)) : b;
    };
    const setView = (dir) => {
      const b = box(), c = b.getCenter(new THREE.Vector3()), r = b.getSize(new THREE.Vector3()).length() || 100;
      const d = new THREE.Vector3(...dir).normalize();
      camera.up.set(0, 0, 1);
      if (Math.abs(d.z) > 0.99) camera.up.set(0, d.z > 0 ? 1 : -1, 0);
      camera.position.copy(c).addScaledVector(d, r * 2.2);
      controls.target.copy(c);
      camera.updateProjectionMatrix();
      controls.update();
    };
    runtime.view3d = { setView: (v) => setView(VIEWS[v] || v), fit: () => setView(camera.position.clone().sub(controls.target).normalize().toArray()) };

    const hits = (ev, groups) => {
      const r = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
      ray.params.Line.threshold = camera.position.distanceTo(controls.target) / 250;
      return { list: ray.intersectObjects(groups, true), ray: ray.ray };
    };

    let down = null;
    const onDown = (ev) => { down = [ev.clientX, ev.clientY]; };
    const onUp = (ev) => {
      if (!down || ev.button !== 0 || Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) > 4) return;
      down = null;
      const s = getState(), pr = s.prompt;
      if (pr?.kind === "select" || (!pr && s.mode === "3d" && ev.altKey)) {
        const h = hits(ev, [sketchG]).list[0];
        if (h) { const id = h.object.userData.ent; setState({ selection: s.selection.includes(id) ? s.selection.filter((x) => x !== id) : [...s.selection, id] }); }
        return;
      }
      if (pr?.kind === "point3d" || pr?.kind === "point" || pr?.kind === "dist") {
        const { list, ray: rr } = hits(ev, [bodiesG, meshG]);
        const h = list.find((x) => x.object.isMesh);
        if (h && pr.kind === "point3d") {
          const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
          return respond({ type: "point3d", p: h.point.toArray().map((v) => +v.toFixed(4)), n: n.toArray().map((v) => +v.toFixed(6)), body: h.object.userData.body });
        }
        const g = rr.intersectPlane(ground, new THREE.Vector3());
        if (!g) return;
        const p = [+g.x.toFixed(4), +g.y.toFixed(4)];
        return respond(pr.kind === "point3d" ? { type: "point3d", p: [...p, 0] } : { type: "point", p });
      }
      const h = hits(ev, [bodiesG, meshG]).list.find((x) => x.object.userData.body);
      const id = h?.object.userData.body || null;
      if (pr?.kind === "body") { if (id) respond({ type: "body", id }); return; }
      if (!pr) setState({ selectedBody: id, selectedFeature: id || s.selectedFeature });
    };
    const onMove = (ev) => {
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

    let raf;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (getState().mode !== "3d") return;
      controls.update();
      sun.position.copy(camera.position).add(new THREE.Vector3(50, 80, 120));
      renderer.render(scene, camera);
      cubeRef.current?.sync(camera, controls.target);
    };
    loop();

    let last = {};
    const sync = () => {
      const s = getState();
      if (s.mode !== "3d") return; // caught up with when the 3D view is opened
      if (s.bodies !== last.b || s.visual !== last.v || s.hlBodies !== last.h || s.selectedBody !== last.sb || s.selectedFeature !== last.sf || s.doc.features !== last.f) {
        const first = !last.b?.length && s.bodies.length;
        buildBodies();
        if (first) setView([-1, -1, 0.8]);
      }
      if (s.doc.entities !== last.e || s.selection !== last.s || s.doc.layers !== last.l) buildSketch();
      if (s.viewReq !== last.vr && s.viewReq) setView(VIEWS[s.viewReq.v]);
      if (s.zoomFit3d !== last.zf && s.zoomFit3d) setTimeout(() => runtime.view3d.fit(), 50);
      last = { b: s.bodies, v: s.visual, h: s.hlBodies, sb: s.selectedBody, sf: s.selectedFeature, f: s.doc.features, e: s.doc.entities, s: s.selection, l: s.doc.layers, vr: s.viewReq, zf: s.zoomFit3d };
    };
    const unsub = subscribe(sync);
    sync();
    if (!getState().bodies.length) setView([-1, -1, 0.8]);

    return () => {
      cancelAnimationFrame(raf); unsub(); ro.disconnect(); controls.dispose(); renderer.dispose();
      el.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div className="relative h-full w-full bg-[#12161F]">
      <div ref={host} className="absolute inset-0" />
      <ViewCube ref={cubeRef} onPick={(v) => runtime.view3d?.setView(v)} />
      <div className="pointer-events-none absolute bottom-3 left-3 font-mono text-[10px] text-[#5E6877]" data-testid="viewport-hint">
        Sol: döndür · Orta/Sağ: kaydır · Tekerlek: yakınlaştır · Gövdeye tıkla: seç
      </div>
    </div>
  );
};
