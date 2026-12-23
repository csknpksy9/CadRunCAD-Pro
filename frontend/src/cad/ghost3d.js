// The model behind an open sketch: a shaded picture of it, seen straight onto the plane of the sketch and drawn to the
// scale of the drawing in front of it.
import * as THREE from "three";

let studio = null, made = null;
function start() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }), scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), model = new THREE.Group(), sun = new THREE.DirectionalLight(0xffffff, 1.5);
  renderer.setClearColor(0, 0);
  scene.add(new THREE.HemisphereLight(0xdfe8f5, 0x1a1e27, 1.1), sun, sun.target, model);
  return { renderer, scene, camera, model, sun, skin: new THREE.MeshStandardMaterial({ color: 0x5c6980, metalness: 0.2, roughness: 0.6, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }), ink: new THREE.LineBasicMaterial({ color: 0x1a2230 }) };
}
function fill(ghost) {
  const { model, skin, ink } = studio;
  while (model.children.length) model.remove(model.children[0].geometry.dispose() || model.children[0]);
  for (const b of ghost.bodies) {
    const g = new THREE.BufferGeometry(), l = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(b.positions, 3)); g.setIndex(b.indices);
    if (b.normals) g.setAttribute("normal", new THREE.Float32BufferAttribute(b.normals, 3)); else g.computeVertexNormals();
    l.setAttribute("position", new THREE.Float32BufferAttribute(b.edges, 3));
    model.add(new THREE.Mesh(g, skin), new THREE.LineSegments(l, ink));
  }
  made = ghost;
}
// A canvas with the picture for a view (centre, pixels per mm, size in pixels), or null without a model
export function ghostPicture(ghost, v, ratio) {
  if (!ghost.bodies?.length || studio === false) return null;
  try {
    studio = studio || start();
    if (made !== ghost) fill(ghost);
    const { renderer, scene, camera, model, sun } = studio, F = ghost.frame, V = (a) => new THREE.Vector3(...a), w = v.w / v.scale / 2, h = v.h / v.scale / 2;
    const at = V(F.o).addScaledVector(V(F.x), v.cx).addScaledVector(V(F.y), v.cy), ball = new THREE.Box3().setFromObject(model).getBoundingSphere(new THREE.Sphere()), far = ball.radius + ball.center.distanceTo(at) + 1;
    renderer.setPixelRatio(ratio); renderer.setSize(v.w, v.h, false);
    Object.assign(camera, { left: -w, right: w, top: h, bottom: -h, near: 0, far: far * 2 });
    camera.up.copy(V(F.y)); camera.position.copy(at).addScaledVector(V(F.n), far); camera.lookAt(at); camera.updateProjectionMatrix();
    sun.position.copy(camera.position).addScaledVector(V(F.y), far * 0.5).addScaledVector(V(F.x), -far * 0.3); sun.target.position.copy(at);
    renderer.render(scene, camera);
    return renderer.domElement;
  } catch (e) { studio = false; return null; } // no 3D graphics here: the edges alone are drawn
}
