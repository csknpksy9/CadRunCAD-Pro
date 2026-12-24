// The shapes of bodies for the 3D view. Every placed copy of a part shows the same buffers at a place of its own, and
// what lies under the cursor is found face by face instead of going through every triangle.
import * as THREE from "three";

const shared = (g) => { g.userData.shared = true; g.computeBoundingBox(); g.computeBoundingSphere(); return g; };
// The buffers of a shape, made when it is first shown and let go with it
export function geometryOf(shape) {
  if (!shape.g3) {
    const solid = new THREE.BufferGeometry(), lines = new THREE.BufferGeometry();
    solid.setAttribute("position", new THREE.BufferAttribute(shape.positions, 3)); solid.setAttribute("normal", new THREE.BufferAttribute(shape.normals, 3)); solid.setIndex(new THREE.BufferAttribute(shape.indices, 1));
    lines.setAttribute("position", new THREE.BufferAttribute(new Float32Array(shape.edges), 3));
    shape.g3 = { solid: shared(solid), lines: shared(lines) };
    shape.free = () => { solid.dispose(); lines.dispose(); shape.g3 = null; };
  }
  return shape.g3;
}
export const placeOf = (b) => (b.m ? new THREE.Matrix4().set(...b.m, 0, 0, 0, 1) : null);

// Boxes round pieces of a list of points: [x0, y0, z0, x1, y1, z1, …]
function boxes(n, points) {
  const B = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    let a = Infinity, b = Infinity, c = Infinity, d = -Infinity, e = -Infinity, f = -Infinity;
    points(i, (P, k) => { const x = P[k], y = P[k + 1], z = P[k + 2]; if (x < a) a = x; if (y < b) b = y; if (z < c) c = z; if (x > d) d = x; if (y > e) e = y; if (z > f) f = z; });
    B.set([a, b, c, d, e, f], i * 6);
  }
  return B;
}
const faceBoxes = (s) => (s.faceBoxes = s.faceBoxes || boxes(s.faces.length, (i, add) => { const f = s.faces[i]; for (let k = f.s; k < f.s + f.c; k++) add(s.positions, s.indices[k] * 3); }));
const edgeBoxes = (s) => (s.edgeBoxes = s.edgeBoxes || boxes(s.edgeGroups.length, (i, add) => { const g = s.edgeGroups[i]; for (let k = g.s * 6; k < (g.s + g.c) * 6; k += 3) add(s.edges, k); }));

const inv = new THREE.Matrix4(), ray = new THREE.Ray(), box = new THREE.Box3(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), P = new THREE.Vector3(), Q = new THREE.Vector3(), N = new THREE.Vector3();
const near = (L, i, by) => { box.min.set(L[i] - by, L[i + 1] - by, L[i + 2] - by); box.max.set(L[i + 3] + by, L[i + 4] + by, L[i + 5] + by); return ray.intersectsBox(box); };

export class BodyMesh extends THREE.Mesh {
  raycast(caster, hits) {
    const s = this.userData.b.shape, V = s.positions, I = s.indices;
    ray.copy(caster.ray).applyMatrix4(inv.copy(this.matrixWorld).invert());
    if (!I.length || !ray.intersectsBox(this.geometry.boundingBox)) return;
    const L = faceBoxes(s);
    s.faces.forEach((f, i) => {
      if (!near(L, i * 6, 1e-3)) return;
      for (let k = f.s; k < f.s + f.c; k += 3) {
        const [a, b, c] = [I[k], I[k + 1], I[k + 2]];
        if (!ray.intersectTriangle(A.fromArray(V, a * 3), B.fromArray(V, b * 3), C.fromArray(V, c * 3), false, P)) continue;
        const point = P.clone().applyMatrix4(this.matrixWorld), distance = caster.ray.origin.distanceTo(point);
        if (distance < caster.near || distance > caster.far) continue;
        hits.push({ distance, point, object: this, faceIndex: k / 3, face: { a, b, c, normal: THREE.Triangle.getNormal(A, B, C, new THREE.Vector3()), materialIndex: 0 } });
      }
    });
  }
}
export class BodyLines extends THREE.LineSegments {
  raycast(caster, hits) {
    const s = this.userData.b.shape, V = s.edges, far = caster.params.Line.threshold;
    ray.copy(caster.ray).applyMatrix4(inv.copy(this.matrixWorld).invert());
    if (!V.length || !ray.intersectsBox(box.copy(this.geometry.boundingBox).expandByScalar(far))) return;
    const L = edgeBoxes(s);
    s.edgeGroups.forEach((g, i) => {
      if (!near(L, i * 6, far)) return;
      for (let k = g.s; k < g.s + g.c; k++) {
        if (ray.distanceSqToSegment(A.fromArray(V, k * 6), B.fromArray(V, k * 6 + 3), P, Q) > far * far) continue;
        const distance = caster.ray.origin.distanceTo(P.applyMatrix4(this.matrixWorld));
        if (distance >= caster.near && distance <= caster.far) hits.push({ distance, point: Q.clone().applyMatrix4(this.matrixWorld), index: k * 2, object: this });
      }
    });
  }
}

// Some faces of a body as a geometry of their own, at the place of the body
export function patch(b, faces) {
  const s = b.shape, at = placeOf(b), to = new Map(), pos = [], idx = [];
  for (const f of faces) for (let k = f.s; k < f.s + f.c; k++) {
    const i = s.indices[k];
    let j = to.get(i);
    if (j == null) { to.set(i, (j = to.size)); N.fromArray(s.positions, i * 3); if (at) N.applyMatrix4(at); pos.push(N.x, N.y, N.z); }
    idx.push(j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}
// Whether a face with this name can be one of the body
export const mayOwn = (b, name) => !!name && (!b.pre || name.startsWith(`${b.pre}/`));
