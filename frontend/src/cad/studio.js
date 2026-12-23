// The model as it would look in reality: materials, surroundings, floor and shadows, and the finished picture.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { SCENES, sceneOf } from "./looks";

// Grain that follows the solid itself, as these bodies have no texture coordinates
const GRAIN = `
float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;
const GRAINS = {
  wood: ["#include <color_fragment>", "vec3 q = vSolid / grainSize; float r = length(q.yz + vec2(3.1, 7.7) + 0.35 * n3(vec3(q.x * 0.25, q.yz * 1.5))) * 5.0 + 0.6 * n3(q * vec3(0.5, 3.0, 3.0)); float w = smoothstep(0.1, 0.9, 0.5 + 0.5 * sin(r * 6.2831)); float f = n3(q * vec3(6.0, 110.0, 110.0)); diffuseColor.rgb *= mix(0.62, 1.08, w) * mix(0.86, 1.06, f);"],
  brushed: ["#include <roughnessmap_fragment>", "float f = n3(vSolid / grainSize * vec3(3.0, 260.0, 260.0)); roughnessFactor = clamp(roughnessFactor * mix(0.65, 1.45, f), 0.05, 1.0); diffuseColor.rgb *= mix(0.9, 1.06, f);"],
};

export function makeStudio(renderer, scene, camera, controls) {
  let env = null, on = false, size = 100;
  const cache = new Map(), group = new THREE.Group(), sun = new THREE.DirectionalLight(0xffffff, 2), dome = new THREE.DirectionalLight(0xffffff, 0), bed = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.35 }));
  group.visible = false; bed.receiveShadow = true;
  for (const l of [sun, dome]) { l.castShadow = true; l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -0.0005; group.add(l, l.target); }
  group.add(bed); scene.add(group);

  // The material for a look
  const material = (q, hl) => {
    const key = `${q.k}${q.color}${hl}${size.toFixed(1)}`;
    if (!cache.has(key)) {
      const m = new THREE.MeshPhysicalMaterial({ color: hl ? "#4fc3f7" : q.color, metalness: q.metal, roughness: q.rough, side: THREE.DoubleSide, ...(q.coat ? { clearcoat: 1, clearcoatRoughness: 0.08 } : {}), ...(q.clear ? { transparent: true, opacity: 1 - q.clear * 0.72, envMapIntensity: 1.6 } : {}) });
      if (q.grain) m.onBeforeCompile = (s) => {
        const [spot, code] = GRAINS[q.grain];
        s.uniforms.grainSize = { value: size * 0.12 };
        s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vSolid;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvSolid = position;");
        s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vSolid; uniform float grainSize;${GRAIN}`).replace(spot, `${spot}\n{ ${code} }`);
      };
      m.customProgramCacheKey = () => q.grain || "";
      m.userData.cached = true; m.userData.clear = !!q.clear;
      cache.set(key, m);
    }
    return cache.get(key);
  };
  const paper = (q) => { // a soft light behind the model, lighter in the middle
    const c = document.createElement("canvas"), g = c.getContext("2d"), [, a, b] = SCENES[q.bg] || [];
    c.width = 512; c.height = 512;
    if (a) { const r = g.createRadialGradient(256, 210, 30, 256, 256, 380); r.addColorStop(0, a); r.addColorStop(1, b); g.fillStyle = r; } else g.fillStyle = q.bg;
    g.fillRect(0, 0, 512, 512);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const aim = (l, dir, c, r) => {
    l.position.copy(c).addScaledVector(dir, r * 3); l.target.position.copy(c); l.target.updateMatrixWorld();
    l.shadow.normalBias = r * 0.006;
    const k = l.shadow.camera; k.left = k.bottom = -r * 1.6; k.right = k.top = r * 1.6; k.near = r * 0.5; k.far = r * 8; k.updateProjectionMatrix();
  };
  const toward = (q) => { const a = (q.az * Math.PI) / 180, e = (q.el * Math.PI) / 180; return new THREE.Vector3(-Math.cos(e) * Math.sin(a), -Math.cos(e) * Math.cos(a), Math.sin(e)); };
  let center = new THREE.Vector3(), radius = 50;
  const measure = (box) => { center = box.getCenter(new THREE.Vector3()); radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 1e-3); size = +(radius * 2).toPrecision(2); };
  const show = (doc, box) => {
    const q = sceneOf(doc);
    on = true;
    if (!env) { const g = new THREE.PMREMGenerator(renderer); env = g.fromScene(new RoomEnvironment(), 0.03).texture; g.dispose(); }
    measure(box);
    scene.environment = env; scene.environmentIntensity = 0.75 * q.light; scene.environmentRotation.set(Math.PI / 2, 0, 0);
    scene.background?.dispose?.(); scene.background = paper(q);
    renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    sun.intensity = 2.2 * q.light; sun.castShadow = !!q.shadow; dome.intensity = 0; dome.castShadow = false;
    aim(sun, toward(q), center, radius);
    bed.visible = !!q.floor && !!q.shadow; bed.scale.setScalar(radius * 14); bed.position.set(center.x, center.y, box.min.z - radius * 0.002);
    group.visible = true;
  };
  const hide = () => {
    if (!on) return;
    on = false; group.visible = false; scene.environment = null; scene.background?.dispose?.(); scene.background = null;
    renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = false;
    scene.traverse((o) => { if (o.material) [o.material].flat().forEach((m) => { m.needsUpdate = true; }); });
  };

  // A picture of w × h points, put together from n passes with the lights and the camera moved a little each time:
  // soft shadows, darker corners and smooth edges. tick(share) returns false to stop.
  const picture = async (doc, w, h, n, tick, fit) => {
    const q = sceneOf(doc), was = { size: renderer.getSize(new THREE.Vector2()), ratio: renderer.getPixelRatio(), aspect: camera.aspect }, opt = { type: THREE.HalfFloatType, samples: 0 };
    const one = new THREE.WebGLRenderTarget(w, h, opt), sum = new THREE.WebGLRenderTarget(w, h, { ...opt, type: THREE.FloatType, depthBuffer: false }), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    const add = new THREE.ShaderMaterial({ uniforms: { t: { value: one.texture }, k: { value: 1 / n } }, vertexShader: "varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }", fragmentShader: "varying vec2 u; uniform sampler2D t; uniform float k; void main() { gl_FragColor = vec4(min(texture2D(t, u).rgb, 24.0) * k, k); }", blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, depthTest: false, depthWrite: false });
    const put = new THREE.MeshBasicMaterial({ map: sum.texture, depthTest: false }), main = toward(q), side = new THREE.Vector3(0, 0, 1).cross(main).normalize(), up = main.clone().cross(side), auto = renderer.autoClear;
    const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
    let blob = null, zoom = 1, off = [0, 0];
    try {
      renderer.setPixelRatio(1); camera.aspect = w / h; camera.updateProjectionMatrix();
      if (fit) { // enlarge the part of the view where the model is
        camera.updateMatrixWorld();
        const P = fit.map((p) => new THREE.Vector3(...p).project(camera)), X = P.map((p) => (p.x + 1) / 2), Y = P.map((p) => (1 - p.y) / 2), [x0, x1, y0, y1] = [Math.min(...X), Math.max(...X), Math.min(...Y), Math.max(...Y)];
        zoom = 0.72 / Math.max(x1 - x0, y1 - y0); off = [((x0 + x1) / 2) * w * zoom - w / 2, ((y0 + y1) / 2) * h * zoom - h / 2];
      }
      scene.environmentIntensity = 0.45 * q.light; sun.intensity = 1.9 * q.light; dome.intensity = 1.1 * q.light; dome.castShadow = !!q.shadow;
      renderer.setRenderTarget(sum); renderer.setClearColor(0x000000, 0); renderer.clear();
      quad.frustumCulled = false;
      for (let i = 0; i < n; i++) {
        const [a, b, c, d] = [2, 3, 5, 7].map((p) => halton(i + 1, p)), r = 0.14 * Math.sqrt(a), t = 2 * Math.PI * b, z = Math.sqrt(1 - c * 0.92), v = 2 * Math.PI * d, s = Math.sqrt(1 - z * z);
        aim(sun, main.clone().addScaledVector(side, r * Math.cos(t)).addScaledVector(up, r * Math.sin(t)).normalize(), center, radius);
        aim(dome, new THREE.Vector3(s * Math.cos(v), s * Math.sin(v), Math.max(z, 0.12)).normalize(), center, radius);
        camera.setViewOffset(w * zoom, h * zoom, off[0] + halton(i + 1, 2) - 0.5, off[1] + halton(i + 1, 3) - 0.5, w, h);
        renderer.setRenderTarget(one); renderer.autoClear = true; renderer.render(scene, camera);
        quad.material = add; renderer.setRenderTarget(sum); renderer.autoClear = false; renderer.render(quad, flat);
        if (i % 4 === 3 || i === n - 1) { renderer.setRenderTarget(null); if (tick((i + 1) / n) === false) return null; await new Promise((f) => setTimeout(f)); }
      }
      camera.clearViewOffset();
      renderer.setRenderTarget(null); renderer.setSize(w, h, false); renderer.autoClear = true;
      quad.material = put; renderer.render(quad, flat);
      blob = await new Promise((f) => renderer.domElement.toBlob(f, "image/png"));
    } finally {
      camera.clearViewOffset(); camera.aspect = was.aspect; camera.updateProjectionMatrix(); renderer.setRenderTarget(null); renderer.autoClear = auto; renderer.setClearColor(0x12161f, 1);
      renderer.setPixelRatio(was.ratio); renderer.setSize(was.size.x, was.size.y); one.dispose(); sum.dispose(); add.dispose(); put.dispose(); quad.geometry.dispose();
    }
    return blob;
  };
  return { material, show, hide, picture, measure, on: () => on };
}
