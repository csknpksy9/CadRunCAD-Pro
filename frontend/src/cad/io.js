// File I/O: DXF writer, project files, backend CAD import/export, mesh & SVG import.
import axios from "axios";
import * as THREE from "three";
import { uid } from "./geom";
import { toDXF } from "./dxf";
import { getState, setState, log, setEntities, setFeatures, runtime } from "./store";

export const API = `${process.env.REACT_APP_BACKEND_URL || ""}/api`;

const toBase64 = (blob) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result.slice(r.result.indexOf(",") + 1));
  r.onerror = () => rej(r.error);
  r.readAsDataURL(blob);
});

// Saves a file: the browser's download, or the system "save as" dialog in the desktop program.
// Resolves to false when the user cancels or the file cannot be written.
export async function download(data, name, type = "application/octet-stream") {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const desktop = window.pywebview?.api;
  if (desktop) {
    const r = await desktop.save_file(name, await toBase64(blob));
    if (r.error) log(`Dosya kaydedilemedi: ${r.error}`, "err");
    else if (!r.path) log("Kaydetme iptal edildi", "warn");
    return !!r.path;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return true;
}

export function pickFile(accept) {
  return new Promise((res) => {
    const i = document.createElement("input");
    i.type = "file"; i.accept = accept;
    i.onchange = () => res(i.files[0] || null);
    i.click();
  });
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
    if (await download(r.data, `${safe(doc.name)}.${ext}`)) log(`${safe(doc.name)}.${ext} kaydedildi (${(r.data.size / 1024).toFixed(1)} KB)`, "result");
  } catch (e) {
    const msg = e.response?.data instanceof Blob ? JSON.parse(await e.response.data.text()).detail : e.message;
    log(`Dışa aktarma hatası: ${msg}`, "err");
  }
}

export async function exportDXF() {
  const { doc } = getState();
  const { dxf, notes } = toDXF(doc);
  if (!(await download(dxf, `${safe(doc.name)}.dxf`, "application/dxf"))) return;
  log(`${safe(doc.name)}.dxf kaydedildi (${doc.entities.length} nesne)`, "result");
  notes.forEach((n) => log(`DXF uyarısı: ${n}`, "warn"));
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
