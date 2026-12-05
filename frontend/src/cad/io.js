// File I/O: DXF writer, project files, backend CAD import/export, mesh & SVG import.
import axios from "axios";
import * as THREE from "three";
import { samplePts, dimGeom, uid, deg, normA } from "./geom";
import { explodeEnt } from "./modify";
import { getState, setState, log, setEntities, setFeatures, runtime } from "./store";

export const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

export function download(data, name, type = "application/octet-stream") {
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function pickFile(accept) {
  return new Promise((res) => {
    const i = document.createElement("input");
    i.type = "file"; i.accept = accept;
    i.onchange = () => res(i.files[0] || null);
    i.click();
  });
}

const ACI = [[1, 255, 0, 0], [2, 255, 255, 0], [3, 0, 255, 0], [4, 0, 255, 255], [5, 0, 0, 255], [6, 255, 0, 255], [7, 255, 255, 255], [8, 128, 128, 128], [30, 255, 127, 0]];
function aci(hex) {
  if (!hex || hex === "BYLAYER") return 256;
  const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return ACI.reduce((best, c) => ((c[1] - r) ** 2 + (c[2] - g) ** 2 + (c[3] - b) ** 2 < best.d ? { d: (c[1] - r) ** 2 + (c[2] - g) ** 2 + (c[3] - b) ** 2, k: c[0] } : best), { d: Infinity, k: 7 }).k;
}

export function toDXF(doc) {
  const o = [];
  const g = (c, v) => o.push(String(c), typeof v === "number" ? (+v.toFixed(8)).toString() : String(v));
  g(0, "SECTION"); g(2, "HEADER"); g(9, "$ACADVER"); g(1, "AC1009"); g(9, "$INSUNITS"); g(70, 4); g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "TABLES");
  g(0, "TABLE"); g(2, "LTYPE"); g(70, 1); g(0, "LTYPE"); g(2, "CONTINUOUS"); g(70, 0); g(3, "Solid line"); g(72, 65); g(73, 0); g(40, 0); g(0, "ENDTAB");
  g(0, "TABLE"); g(2, "LAYER"); g(70, doc.layers.length);
  doc.layers.forEach((l) => { g(0, "LAYER"); g(2, l.name); g(70, l.locked ? 4 : 0); g(62, (l.on ? 1 : -1) * Math.min(255, aci(l.color))); g(6, "CONTINUOUS"); });
  g(0, "ENDTAB"); g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "ENTITIES");
  const head = (t, e) => { g(0, t); g(8, e.layer || "0"); g(62, aci(e.color)); };
  const poly = (e, pts, closed) => { head("POLYLINE", e); g(66, 1); g(10, 0); g(20, 0); g(30, 0); g(70, closed ? 1 : 0); pts.forEach((p) => { g(0, "VERTEX"); g(8, e.layer || "0"); g(10, p[0]); g(20, p[1]); g(30, 0); }); g(0, "SEQEND"); };
  const write = (e) => {
    switch (e.type) {
      case "line": head("LINE", e); g(10, e.p1[0]); g(20, e.p1[1]); g(30, 0); g(11, e.p2[0]); g(21, e.p2[1]); g(31, 0); break;
      case "circle": head("CIRCLE", e); g(10, e.c[0]); g(20, e.c[1]); g(30, 0); g(40, e.r); break;
      case "arc": head("ARC", e); g(10, e.c[0]); g(20, e.c[1]); g(30, 0); g(40, e.r); g(50, deg(normA(e.a0))); g(51, deg(normA(e.a1))); break;
      case "polyline": poly(e, e.pts, e.closed); break;
      case "spline": case "ellipse": poly(e, samplePts(e), false); break;
      case "point": head("POINT", e); g(10, e.p[0]); g(20, e.p[1]); g(30, 0); break;
      case "text": String(e.text).split("\n").forEach((t, i) => { head("TEXT", e); g(10, e.p[0]); g(20, e.p[1] - i * e.h * 1.4); g(30, 0); g(40, e.h); g(1, t); g(50, deg(e.rot || 0)); }); break;
      case "hatch": e.loops.forEach((l) => poly(e, l, true)); break;
      case "xline": write({ ...e, type: "line", p1: [e.p[0] - e.dir[0] * 1e4, e.p[1] - e.dir[1] * 1e4], p2: [e.p[0] + e.dir[0] * 1e4, e.p[1] + e.dir[1] * 1e4] }); break;
      case "dim": {
        const d = dimGeom(e);
        explodeEnt(e).forEach(write);
        d.arrows.forEach((a) => { const s = (e.th || 2.5) * 0.9, b = [a.p[0] - a.dir[0] * s, a.p[1] - a.dir[1] * s], n = [-a.dir[1] * s * 0.3, a.dir[0] * s * 0.3]; head("SOLID", e); [a.p, [b[0] + n[0], b[1] + n[1]], [b[0] - n[0], b[1] - n[1]], [b[0] - n[0], b[1] - n[1]]].forEach((p, i) => { g(10 + i, p[0]); g(20 + i, p[1]); g(30 + i, 0); }); });
        break;
      }
      case "leader": explodeEnt(e).forEach(write); break;
      default:
    }
  };
  doc.entities.forEach(write);
  g(0, "ENDSEC"); g(0, "EOF");
  return o.join("\n");
}

const safe = (s) => (s || "model").replace(/[^\w\-ğüşöçıİĞÜŞÖÇ ]/g, "").trim().replace(/\s+/g, "_") || "model";

export async function exportSolid(fmt) {
  const { doc } = getState();
  const feats = doc.features.filter((f) => !f.suppressed);
  if (!feats.length) return log("Dışa aktarılacak 3B gövde yok. Önce EXTRUDE/BOX vb. ile katı oluşturun.", "err");
  log(`${fmt.toUpperCase()} oluşturuluyor (OpenCASCADE B-rep)...`);
  try {
    const r = await axios.post(`${API}/cad/export/${fmt}`, { features: feats, name: doc.name }, { responseType: "blob" });
    const ext = { step: "step", stl: "stl", iges: "igs", brep: "brep" }[fmt];
    download(r.data, `${safe(doc.name)}.${ext}`);
    log(`${safe(doc.name)}.${ext} indirildi (${(r.data.size / 1024).toFixed(1)} KB)`, "result");
  } catch (e) {
    const msg = e.response?.data instanceof Blob ? JSON.parse(await e.response.data.text()).detail : e.message;
    log(`Dışa aktarma hatası: ${msg}`, "err");
  }
}

export function exportDXF() {
  const { doc } = getState();
  download(toDXF(doc), `${safe(doc.name)}.dxf`, "application/dxf");
  log(`${safe(doc.name)}.dxf indirildi (${doc.entities.length} nesne)`, "result");
}

export function projectData() {
  const { doc } = getState();
  return { app: "OpenCAD Pro", version: 1, ...doc };
}

function objectToPositions(obj, yUp) {
  obj.updateMatrixWorld(true);
  const out = [];
  const fix = new THREE.Matrix4().makeRotationX(yUp ? Math.PI / 2 : 0);
  obj.traverse((m) => {
    if (!m.isMesh) return;
    let geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(fix, m.matrixWorld));
    const a = geo.attributes.position.array;
    for (let i = 0; i < a.length; i++) out.push(Math.round(a[i] * 1e4) / 1e4);
  });
  return out;
}

async function loadMesh(file, ext) {
  const buf = await file.arrayBuffer();
  if (ext === "stl") {
    const { STLLoader } = await import("three/examples/jsm/loaders/STLLoader.js");
    return objectToPositions(new THREE.Mesh(new STLLoader().parse(buf)), false);
  }
  if (ext === "ply") {
    const { PLYLoader } = await import("three/examples/jsm/loaders/PLYLoader.js");
    return objectToPositions(new THREE.Mesh(new PLYLoader().parse(buf)), false);
  }
  if (ext === "obj") {
    const { OBJLoader } = await import("three/examples/jsm/loaders/OBJLoader.js");
    return objectToPositions(new OBJLoader().parse(new TextDecoder().decode(buf)), true);
  }
  if (ext === "3mf") {
    const { ThreeMFLoader } = await import("three/examples/jsm/loaders/3MFLoader.js");
    return objectToPositions(new ThreeMFLoader().parse(buf), false);
  }
  const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
  const gltf = await new Promise((res, rej) => new GLTFLoader().parse(buf, "", res, rej));
  return objectToPositions(gltf.scene, true);
}

async function loadSVG(file) {
  const { SVGLoader } = await import("three/examples/jsm/loaders/SVGLoader.js");
  const data = new SVGLoader().parse(await file.text());
  const ents = [];
  data.paths.forEach((p) => p.subPaths.forEach((sp) => {
    const pts = sp.getPoints(24).map((v) => [Math.round(v.x * 1e4) / 1e4, -Math.round(v.y * 1e4) / 1e4]);
    if (pts.length < 2) return;
    const closed = sp.autoClose || (pts.length > 2 && Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) < 1e-6);
    ents.push({ id: uid(), type: "polyline", layer: getState().doc.currentLayer, color: "BYLAYER", pts: closed && pts.length > 2 ? pts.slice(0, -1) : pts, closed });
  }));
  return ents;
}

export const IMPORT_ACCEPT = ".step,.stp,.iges,.igs,.brep,.stl,.obj,.3mf,.gltf,.glb,.ply,.dxf,.svg,.ocad,.json";

export async function importFile(file) {
  if (!file) return;
  const ext = file.name.split(".").pop().toLowerCase();
  const base = file.name.replace(/\.[^.]+$/, "");
  const { addFeature } = await import("./commands3d");
  setState({ building: true });
  try {
    if (["step", "stp", "iges", "igs", "brep"].includes(ext)) {
      log(`${file.name} OpenCASCADE ile okunuyor...`);
      const fd = new FormData(); fd.append("file", file);
      const r = await axios.post(`${API}/cad/import`, fd);
      addFeature("imported", { brep: r.data.brep, format: ext.toUpperCase() }, base);
      setState({ zoomFit3d: Date.now() });
    } else if (["stl", "obj", "3mf", "gltf", "glb", "ply"].includes(ext)) {
      const positions = await loadMesh(file, ext);
      const tris = positions.length / 9;
      if (!tris) throw new Error("Dosyada üçgen bulunamadı");
      addFeature("mesh", { positions, format: ext.toUpperCase(), triangles: tris }, base);
      log(`${tris} üçgenli mesh yüklendi. STEP'e yüzey kabuğu olarak aktarılır (katı değildir).`, "warn");
      setState({ zoomFit3d: Date.now() });
    } else if (ext === "dxf") {
      const fd = new FormData(); fd.append("file", file);
      const r = await axios.post(`${API}/dxf/import`, fd);
      const known = new Set(getState().doc.layers.map((l) => l.name));
      const newLayers = r.data.layers.filter((l) => !known.has(l.name)).map((l) => ({ ...l, ltype: "Continuous", on: true, locked: false }));
      const ents = r.data.entities.map((e) => ({ ...e, id: uid(), color: e.color || "BYLAYER" }));
      setState((s) => ({ doc: { ...s.doc, layers: [...s.doc.layers, ...newLayers] } }));
      setEntities((l) => [...l, ...ents]);
      setState({ mode: "2d", zoomFit2d: Date.now() });
      log(`${file.name}: ${ents.length} nesne, ${newLayers.length} yeni katman içe aktarıldı`, "result");
    } else if (ext === "svg") {
      const ents = await loadSVG(file);
      setEntities((l) => [...l, ...ents]);
      setState({ mode: "2d", zoomFit2d: Date.now() });
      log(`${file.name}: ${ents.length} yol içe aktarıldı`, "result");
    } else if (ext === "ocad" || ext === "json") {
      const data = JSON.parse(await file.text());
      if (getState().dirty && !window.confirm("Kaydedilmemiş değişiklikler kaybolacak. Dosya açılsın mı?")) return;
      const { resetDoc } = await import("./store");
      resetDoc({ ...data, cloudId: null });
      setState({ zoomFit2d: Date.now(), zoomFit3d: Date.now() });
      log(`${file.name} açıldı`, "result");
    } else {
      log(`Desteklenmeyen biçim: .${ext}. DWG/SLDPRT/IPT/CATPart dosyalarını önce kendi programlarında STEP'e çevirin.`, "err");
    }
  } catch (e) {
    log(`İçe aktarma hatası: ${e.response?.data?.detail || e.message}`, "err");
  } finally {
    setState({ building: false });
  }
}

export async function authHeaders() {
  const t = runtime.getToken && (await runtime.getToken());
  return t ? { Authorization: `Bearer ${t}` } : {};
}

export async function saveCloud(nameOverride) {
  const { doc } = getState();
  const name = nameOverride || doc.name;
  const body = { name, doc: projectData() };
  const headers = await authHeaders();
  const r = doc.cloudId
    ? await axios.put(`${API}/projects/${doc.cloudId}`, body, { headers })
    : await axios.post(`${API}/projects`, body, { headers });
  setState((s) => ({ doc: { ...s.doc, cloudId: r.data.id, name }, dirty: false }));
  log(`"${name}" buluta kaydedildi`, "result");
}

export { setFeatures };
