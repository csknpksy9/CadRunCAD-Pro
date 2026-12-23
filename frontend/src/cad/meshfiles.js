// Triangle meshes of other programs as a flat list of corners in mm, z upwards.
import * as THREE from "three";

function corners(obj, yUp, scale = 1) {
  obj.updateMatrixWorld(true);
  const out = [], fix = new THREE.Matrix4().makeRotationX(yUp ? Math.PI / 2 : 0).multiply(new THREE.Matrix4().makeScale(scale, scale, scale));
  obj.traverse((m) => {
    if (!m.isMesh) return;
    const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(), M = new THREE.Matrix4().multiplyMatrices(fix, m.matrixWorld), n = m.isInstancedMesh ? m.count : 1;
    for (let k = 0; k < n; k++) {
      const g = n > 1 ? geo.clone() : geo, one = new THREE.Matrix4();
      if (m.isInstancedMesh) m.getMatrixAt(k, one);
      g.applyMatrix4(M.clone().multiply(one));
      const a = g.attributes.position;
      for (let i = 0; i < a.count; i++) out.push(Math.round(a.getX(i) * 1e4) / 1e4, Math.round(a.getY(i) * 1e4) / 1e4, Math.round(a.getZ(i) * 1e4) / 1e4);
    }
  });
  return out;
}

export function parseOFF(text) {
  const w = text.replace(/#.*/g, "").trim().split(/\s+/);
  if (!/^(C|N|ST)*OFF$/i.test(w[0])) throw new Error("OFF dosyası değil");
  if (!/^OFF$/i.test(w[0])) throw new Error("renkli ya da normalli OFF türü desteklenmiyor");
  const nv = +w[1], nf = +w[2], out = [];
  let i = 4;
  const V = Array.from({ length: nv }, () => [+w[i++], +w[i++], +w[i++]]);
  // a line of a face may end with a colour, so faces are taken line by line
  const rows = text.replace(/#.*/g, "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(-nf);
  for (const r of rows) { const [n, ...ix] = r.split(/\s+/).map(Number); for (let k = 1; k + 1 < n; k++) out.push(...V[ix[0]], ...V[ix[k]], ...V[ix[k + 1]]); }
  return out;
}

async function unit3mf(b) {
  const { unzipSync } = await import("three/examples/jsm/libs/fflate.module.js"), F = unzipSync(new Uint8Array(b), { filter: (f) => /\.model$/i.test(f.name) });
  const head = Object.values(F).map((d) => new TextDecoder().decode(d.subarray(0, 4000))).find((s) => /<model[^>]*\sunit=/.test(s));
  return { micron: 0.001, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 }[/<model[^>]*\sunit="(\w+)"/.exec(head || "")?.[1]] || 1;
}

const L = {
  stl: async (b) => corners(new THREE.Mesh(new (await import("three/examples/jsm/loaders/STLLoader.js")).STLLoader().parse(b)), false),
  ply: async (b) => corners(new THREE.Mesh(new (await import("three/examples/jsm/loaders/PLYLoader.js")).PLYLoader().parse(b)), false),
  vtk: async (b) => corners(new THREE.Mesh(new (await import("three/examples/jsm/loaders/VTKLoader.js")).VTKLoader().parse(b)), false),
  obj: async (b, t) => corners(new (await import("three/examples/jsm/loaders/OBJLoader.js")).OBJLoader().parse(t()), !/^#.*(OpenCAD Pro|KadranCAD|CADRUN)/m.test(t().slice(0, 200))),
  "3mf": async (b) => corners(new (await import("three/examples/jsm/loaders/3MFLoader.js")).ThreeMFLoader().parse(b), false, await unit3mf(b)),
  amf: async (b) => corners(new (await import("three/examples/jsm/loaders/AMFLoader.js")).AMFLoader().parse(b), false),
  "3ds": async (b) => corners(new (await import("three/examples/jsm/loaders/TDSLoader.js")).TDSLoader().parse(b, ""), false),
  wrl: async (b, t) => corners(new (await import("three/examples/jsm/loaders/VRMLLoader.js")).VRMLLoader().parse(t(), ""), true),
  // these say how long their unit is
  dae: async (b, t) => corners(new (await import("three/examples/jsm/loaders/ColladaLoader.js")).ColladaLoader().parse(t(), "").scene, true, 1000),
  fbx: async (b) => { const o = new (await import("three/examples/jsm/loaders/FBXLoader.js")).FBXLoader().parse(b, ""); return corners(o, true, 10 * (o.userData.unitScaleFactor || 1)); },
  gltf: async (b) => { const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js"); return corners((await new Promise((res, rej) => new GLTFLoader().parse(b, "", res, rej))).scene, true, 1000); },
  off: async (b, t) => parseOFF(t()),
};
L.glb = L.gltf; L.vrml = L.wrl;

export const MESH_EXT = Object.keys(L);
export async function loadMesh(file, ext) {
  const b = await file.arrayBuffer();
  return L[ext](b, () => new TextDecoder().decode(b));
}
