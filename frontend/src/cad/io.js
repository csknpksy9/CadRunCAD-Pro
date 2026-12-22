// File I/O: DXF writer, project files, backend CAD import/export, mesh & SVG import.
import axios from "axios";
import * as THREE from "three";
import { uid } from "./geom";
import { toDXF } from "./dxf";
import { exportDoc } from "./exportdoc";
import { toDoc } from "./importdoc";
import { pack, everyEnt } from "./spaces";
import { payload } from "./solid";
import { getState, setState, log, setEntities, setFeatures, resetDoc, newDoc, commit, runtime } from "./store";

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

export function pickFiles(accept) {
  return new Promise((res) => {
    const i = document.createElement("input");
    i.type = "file"; i.accept = accept; i.multiple = true;
    i.onchange = () => res([...i.files]);
    i.click();
  });
}

// ---------- pictures: DWG and DXF only name the files of their pictures, so the files travel beside the drawing in a ZIP ----------
const zipper = () => import("three/examples/jsm/libs/fflate.module.js");
const TYPES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", bmp: "image/bmp", webp: "image/webp", svg: "image/svg+xml" };
const extOf = (n) => n.split(".").pop().toLowerCase();
const baseOf = (n) => n.split(/[\\/]/).pop();
// The files inside a ZIP, and all other files as they are
async function unpack(files) {
  const out = [];
  for (const f of files) {
    if (extOf(f.name) !== "zip") { out.push(f); continue; }
    const { unzipSync } = await zipper();
    for (const [n, b] of Object.entries(unzipSync(new Uint8Array(await f.arrayBuffer())))) if (b.length && !/(^|\/)(\.|__MACOSX)/.test(n)) out.push(new File([b], baseOf(n), { type: TYPES[extOf(n)] || "" }));
  }
  return out;
}
const allEnts = (d) => [d.entities, ...(d.layouts || []).map((l) => l.entities || []), ...Object.values(d.blocks || {}).map((b) => b.entities)].flat();
// Finds the files of the pictures that a drawing only names
export async function linkImages(doc, files) {
  const need = new Set(allEnts(doc).filter((e) => e.type === "image" && !e.src).map((e) => (e.file || "").toLowerCase())), sources = new Map(), F = (await unpack(files)).filter((f) => TYPES[extOf(f.name)]);
  const put = async (n, f) => { try { sources.set(n, (await readImage(f)).src); } catch { log(`${f.name} okunamadı`, "warn"); } };
  for (const f of F) if (need.has(f.name.toLowerCase())) await put(f.name.toLowerCase(), f);
  if (need.size === 1 && !sources.size && F.length === 1) await put([...need][0], F[0]);
  return { sources, found: sources.size, missing: [...need].filter((n) => !sources.has(n)) };
}
// The pictures of a drawing with the names their files get: Map from data to { name, px, bytes }
async function picturesOf(doc) {
  const out = new Map(), used = new Set();
  for (const e of allEnts(doc)) if (e.type === "image" && e.src && !out.has(e.src)) {
    const i = new Image(); i.src = e.src; await i.decode().catch(() => {});
    let blob = await (await fetch(e.src)).blob(), ext = { "image/jpeg": "jpg", "image/gif": "gif", "image/bmp": "bmp", "image/png": "png" }[blob.type];
    const px = [i.naturalWidth || e.px?.[0] || 1000, i.naturalHeight || e.px?.[1] || 1000];
    if (!ext) { // a kind of picture that drawing programs do not read
      const c = document.createElement("canvas"); [c.width, c.height] = px; c.getContext("2d").drawImage(i, 0, 0, ...px);
      blob = await new Promise((r) => c.toBlob(r, "image/png")); ext = "png";
    }
    const stem = safe((e.file || "resim").replace(/\.[^.]+$/, ""));
    let name = `${stem}.${ext}`;
    for (let k = 2; used.has(name.toLowerCase()); k++) name = `${stem}_${k}.${ext}`;
    used.add(name.toLowerCase());
    out.set(e.src, { name, px, bytes: new Uint8Array(await blob.arrayBuffer()) });
  }
  return out;
}

const safe = (s) => (s || "model").replace(/[^\w\-ğüşöçıİĞÜŞÖÇ ]/g, "").trim().replace(/\s+/g, "_") || "model";

export async function exportSolid(fmt) {
  const { doc } = getState();
  const feats = payload(doc, { mesh: true });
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

// ---------- drawings: .ocad, DXF (written and read on the server) and DWG (converted here from and to DXF) ----------
function convert(bytes, toDwg) {
  const base = `${process.env.PUBLIC_URL || ""}/dwg/`, w = new Worker(`${base}worker.js`);
  return new Promise((res, rej) => {
    w.onmessage = ({ data }) => (data.error ? rej(new Error(data.error)) : res(data.out));
    w.onerror = (e) => rej(new Error(e.message || "DWG çeviricisi çalışmadı"));
    w.postMessage({ url: new URL(`${base}opencad_dwg.wasm`, window.location.href).href, bytes, toDwg }, [bytes.buffer]);
  }).finally(() => w.terminate());
}

// → { doc, notes }
export async function readDrawing(file, beside = []) {
  const ext = file.name.split(".").pop().toLowerCase(), name = file.name.replace(/\.[^.]+$/, "");
  if (ext === "ocad" || ext === "json") { const { cloudId, ...doc } = JSON.parse(await file.text()); return { doc: { ...newDoc(), ...doc }, notes: [] }; }
  if (ext === "zip") {
    const F = await unpack([file]), main = F.find((f) => /\.(dwg|dxf|ocad)$/i.test(f.name));
    if (!main) throw new Error("ZIP içinde DWG, DXF veya .ocad dosyası yok");
    return readDrawing(main, F.filter((f) => f !== main));
  }
  let data = file;
  if (ext === "dwg") data = new Blob([await convert(new Uint8Array(await file.arrayBuffer()), false)]);
  const fd = new FormData(); fd.append("file", data, "a.dxf");
  const r = await axios.post(`${API}/dxf/import`, fd);
  const got = toDoc(r.data, name);
  if (!allEnts(got.doc).some((e) => e.type === "image")) return got;
  const { sources, missing } = await linkImages(got.doc, beside);
  if (missing.length) got.notes = [...got.notes, `${missing.length} resmin dosyası (${missing.slice(0, 5).join(", ")}): IMAGERELINK ile seçin`];
  return { ...got, doc: everyEnt(got.doc, (e) => (e.type === "image" && sources.has((e.file || "").toLowerCase()) ? { ...e, src: sources.get(e.file.toLowerCase()) } : e)) };
}

export async function saveDrawing(doc, fmt) {
  let name = `${safe(doc.name)}.${fmt}`;
  const notes = [], drawing = name;
  if (fmt === "ocad") { if (await download(JSON.stringify({ app: "OpenCAD Pro", version: 1, ...pack(doc) }), name, "application/json")) log(`${name} kaydedildi`, "result"); return; }
  setState({ building: true });
  try {
    const pics = await picturesOf(pack(doc)), r = await axios.post(`${API}/dxf/export`, exportDoc(doc, pics), { responseType: "arraybuffer" });
    let data = new Uint8Array(r.data);
    if (fmt === "dwg") data = await convert(data, true);
    if (pics.size) {
      const { zipSync } = await zipper();
      data = zipSync({ [drawing]: data, ...Object.fromEntries([...pics.values()].map((p) => [p.name, [p.bytes, { level: 0 }]])) });
      name = `${safe(doc.name)}_${fmt}.zip`;
      notes.push(`${pics.size} resim çizimin yanında ayrı dosyadır. Alıcı ZIP'i bir klasöre açıp ${drawing} dosyasını açmalı.`);
    }
    if (!(await download(new Blob([data]), name))) return;
    log(`${name} kaydedildi (${pack(doc).entities.length} nesne)`, "result");
  } catch (e) {
    if (fmt === "dwg") return log(`DWG yazılamadı: ${detail(e)}`, "err");
    // without the server the plain writer still gives a usable file
    const r = toDXF(pack(doc));
    name = drawing;
    if (!(await download(r.dxf, name, "application/dxf"))) return;
    log(`${name} sade biçimde kaydedildi, sunucuya ulaşılamadı (${detail(e)})`, "warn");
    notes.push(...r.notes);
  } finally { setState({ building: false }); }
  notes.forEach((n) => log(`${fmt.toUpperCase()} uyarısı: ${n}`, "warn"));
}
const detail = (e) => {
  const d = e.response?.data;
  if (d instanceof ArrayBuffer) try { return JSON.parse(new TextDecoder().decode(d)).detail; } catch { /* not our own message */ }
  return d?.detail || e.message;
};
export const exportDXF = () => saveDrawing(getState().doc, "dxf");
export const exportDWG = () => saveDrawing(getState().doc, "dwg");

export async function readImage(file) {
  const src = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(file); });
  const i = new Image();
  await new Promise((res, rej) => { i.onload = res; i.onerror = () => rej(new Error("resim biçimi tanınmadı")); i.src = src; });
  return { src, name: file.name, w: i.naturalWidth || 100, h: i.naturalHeight || 100 };
}

export function projectData() {
  return { app: "OpenCAD Pro", version: 1, ...pack(getState().doc) };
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

export const IMPORT_ACCEPT = ".step,.stp,.iges,.igs,.brep,.stl,.obj,.3mf,.gltf,.glb,.ply,.dwg,.dxf,.zip,.svg,.ocad,.json";

export async function importFile(file, open = false, beside = []) {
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
    } else if (["dxf", "dwg", "zip"].includes(ext)) {
      if (open && getState().dirty && !window.confirm("Kaydedilmemiş değişiklikler kaybolacak. Dosya açılsın mı?")) return;
      log(`${file.name} okunuyor...`);
      const { doc, notes } = await readDrawing(file, beside);
      if (open) resetDoc(doc);
      else {
        const { mergeDefs } = await import("./commandsDraft"), known = getState().doc.layers.length;
        commit((d) => { const m = mergeDefs(d, doc, base); return { ...m.doc, entities: [...d.entities, ...m.fix(doc.entities)] }; });
        log(`${getState().doc.layers.length - known} yeni katman eklendi`);
      }
      setState({ mode: "2d", zoomFit2d: Date.now() });
      log(`${file.name} ${open ? "açıldı" : "eklendi"}: ${doc.entities.length} nesne, ${Object.keys(doc.blocks).length} blok${open && doc.layouts ? `, ${doc.layouts.length} pafta` : ""}`, "result");
      if (notes.length) log(`Aktarılamayan ya da yaklaşık aktarılan: ${notes.join(", ")}`, "warn");
    } else if (ext === "svg") {
      const ents = await loadSVG(file);
      setEntities((l) => [...l, ...ents]);
      setState({ mode: "2d", zoomFit2d: Date.now() });
      log(`${file.name}: ${ents.length} yol içe aktarıldı`, "result");
    } else if (ext === "ocad" || ext === "json") {
      const data = JSON.parse(await file.text());
      if (getState().dirty && !window.confirm("Kaydedilmemiş değişiklikler kaybolacak. Dosya açılsın mı?")) return;
      resetDoc({ ...data, cloudId: null });
      setState({ zoomFit2d: Date.now(), zoomFit3d: Date.now() });
      log(`${file.name} açıldı`, "result");
    } else {
      log(`Desteklenmeyen biçim: .${ext}. SLDPRT/IPT/CATPart dosyalarını önce kendi programlarında STEP'e çevirin.`, "err");
    }
  } catch (e) {
    log(`İçe aktarma hatası: ${detail(e)}`, "err");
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
