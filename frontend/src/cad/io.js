// File I/O: DXF writer, project files, backend CAD import/export, mesh & SVG import.
import axios from "axios";
import { toDXF } from "./dxf";
import { exportDoc } from "./exportdoc";
import { toDoc } from "./importdoc";
import { drawnAlone, layoutsOf, modelName, outOfSpace, pack, partAlone, everyEnt, shownName } from "./spaces";
import { sheetFrom } from "./sheet";
import { payload } from "./solid";
import { stepExtras } from "./stepfile";
import { uid } from "./geom";
import { IMPORT_ACCEPT, extOf, isNative, isPicture, kindOf, mayHoldParts, refusal } from "./formats";
import { loadMesh } from "./meshfiles";
import { countOf, merged } from "./partinfo";
import { getState, setState, log, setFeatures, resetDoc, newDoc, commit, runtime, newTab, saved, untouched } from "./store";

export const API = `${process.env.REACT_APP_BACKEND_URL || ""}/api`;

const baseOf = (n) => n.split(/[\\/]/).pop(), stem = (n) => n.replace(/\.[^.]+$/, "");
const toBase64 = (blob) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result.slice(r.result.indexOf(",") + 1));
  r.onerror = () => rej(r.error);
  r.readAsDataURL(blob);
});

// Saves a file: the browser's download, or the system "save as" dialog in the desktop program.
// Resolves to false when the user cancels or the file cannot be written, and to its path in the desktop program.
export async function download(data, name, type = "application/octet-stream") {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  if (!blob.size) { log(`${name} kaydedilmedi: dosyanın içi boş çıktı`, "err"); return false; }
  const desktop = window.pywebview?.api;
  if (desktop) {
    const r = await desktop.save_file(name, await toBase64(blob), blob.size);
    if (r.error) log(`Dosya kaydedilemedi: ${r.error}`, "err");
    else if (!r.path) log("Kaydetme iptal edildi", "warn");
    return r.path || false;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 600000); // a browser that asks where to save reads it only after the answer
  return true;
}

const plain = (n) => n.replace(/[\\/:*?"<>|]/g, "_");
// The part or subassembly that is open goes to a file of its own, under its own name. The assembly around it stays as it is.
const partFiles = new Map(); // tab and part → the file it was saved to in this session
const partKey = () => { const { activeTab, doc } = getState(); return `${activeTab} ${doc.part}`; };
export async function savePart(elsewhere = false) {
  const { doc } = getState(), key = partKey(), name = modelName(doc), text = JSON.stringify({ app: "CADRUN", version: 1, ...partAlone(doc) }), own = partFiles.get(key);
  let path = false;
  if (own && !elsewhere) { const r = await window.pywebview.api.save_to(own, await toBase64(new Blob([text]))); if (r.path) path = r.path; else log(`${baseOf(own)} yerine kaydedilemedi (${r.error}). Başka bir yer seçin.`, "err"); }
  path = path || (await download(text, `${plain(name)}.cadrun`, "application/json"));
  if (!path) return false;
  if (typeof path === "string") partFiles.set(key, path);
  log(`${typeof path === "string" ? path : `${name}.cadrun`} kaydedildi (yalnız "${name}")`, "result");
  return true;
}
// Ctrl+S with a part open: the assembly in its file, where it has one, and the part in its own
export async function saveOpen() {
  const { doc, file } = getState();
  if (!doc.part) return saveProject();
  if (file && !(await saveProject())) return false;
  if (file && !partFiles.has(partKey())) { log(`"${modelName(doc)}" montajın içinde kaydedildi. Ayrı bir dosya için Farklı Kaydet'i kullanın.`); return true; }
  if (!(await savePart())) return false;
  if (!file) log(`"${doc.name}" montajının kendisi henüz kaydedilmedi. Tümü için: Dosya > Montajın Tümünü Kaydet.`, "warn");
  return true;
}

// Saves the drawing as the program's own file: again in its place where it has one, or where the user says.
export async function saveProject(elsewhere = false) {
  const { doc, file, activeTab } = getState(), text = JSON.stringify(projectData());
  let path = false;
  if (file && !elsewhere) {
    const r = await window.pywebview.api.save_to(file, await toBase64(new Blob([text])));
    if (r.path) path = r.path; else log(`${baseOf(file)} yerine kaydedilemedi (${r.error}). Başka bir yer seçin.`, "err");
  }
  path = path || (await download(text, `${plain(doc.name)}.cadrun`, "application/json"));
  if (!path) return false;
  const own = typeof path === "string", name = own ? baseOf(path) : `${doc.name}.cadrun`;
  saved(activeTab, doc, own ? { file: path, name: stem(name) } : {});
  log(`${own ? path : name} kaydedildi`, "result");
  return true;
}

// Files for OPEN. The desktop program tells where they are, so that they can be saved there again.
export async function pickOpen() {
  const desktop = window.pywebview?.api;
  return desktop ? fetchGiven(await desktop.open_files(IMPORT_ACCEPT.split(",").map((e) => e.slice(1)))) : pickFiles(IMPORT_ACCEPT);
}
export const fetchGiven = (list) => Promise.all(list.map(async ({ name, path, url }) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${name} okunamadı`);
  return Object.assign(new File([await r.blob()], name), { path });
}));

// Files that are read into the drawing. The desktop program shows its own dialog; the one of the page is for browsers.
export async function pickFiles(accept, many = true) {
  const desktop = window.pywebview?.api;
  if (desktop?.pick_files) {
    const exts = accept.replace("image/*", Object.keys(TYPES).map((e) => `.${e}`).join(",")).split(",").map((e) => e.trim().slice(1));
    try { return await fetchGiven(await desktop.pick_files(exts, many)); } catch (e) { log(`Dosya penceresi açılamadı: ${e.message}`, "err"); return []; }
  }
  return new Promise((res) => {
    const i = document.createElement("input"), end = (F) => { i.remove(); res(F); };
    i.type = "file"; i.accept = accept.replace("image/*", "image/*,.tif,.tiff"); i.multiple = many; i.style.display = "none";
    i.onchange = () => end([...i.files]);
    i.oncancel = () => end([]);
    document.body.append(i); // some browsers forget an input that is not on the page
    i.click();
  });
}
export const pickFile = async (accept) => (await pickFiles(accept, false))[0] || null;

// ---------- pictures: DWG and DXF only name the files of their pictures, so the files travel beside the drawing in a ZIP ----------
const zipper = () => import("three/examples/jsm/libs/fflate.module.js");
const TYPES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", jfif: "image/jpeg", gif: "image/gif", bmp: "image/bmp", webp: "image/webp", svg: "image/svg+xml", avif: "image/avif", ico: "image/x-icon", tif: "image/tiff", tiff: "image/tiff" };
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
  const logos = layoutsOf(doc).map((l) => sheetFrom(doc, l.sheet)).filter((s) => s.logo && s.frame !== false).map((s) => ({ type: "image", src: s.logo.src, file: "logo.png" }));
  for (const e of [...allEnts(doc), ...logos]) if (e.type === "image" && e.src && !out.has(e.src)) {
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

// What the engine says about a file it could not make. Its answer comes as a blob, and is not always JSON.
export async function refused(e) {
  const d = e.response?.data, text = d instanceof Blob ? await d.text() : "";
  try { return JSON.parse(text).detail || e.message; } catch { return text || e.message; }
}

export async function exportSolid(fmt) {
  const { doc, bodies } = getState(), name = modelName(doc);
  const feats = payload(doc, { mesh: true });
  if (!feats.length) return log("Dışa aktarılacak 3B gövde yok. Önce EXTRUDE/BOX vb. ile katı oluşturun.", "err");
  log(`${fmt.toUpperCase()} oluşturuluyor...`);
  try {
    const { lost, ...more } = fmt === "step" ? stepExtras(outOfSpace(doc), bodies) : {};
    const r = await axios.post(`${API}/cad/export/${fmt}`, { features: feats, name, ...(/^(Çizim|Parça|Montaj|Resim)\d*$/i.test(name) ? {} : { title: name }), ...more }, { responseType: "blob" });
    if (more.pmi?.length) log(`${more.pmi.length} ölçü ve tolerans da dosyaya yazıldı`, "result");
    if (lost) log(`${lost} ölçü yazılamadı: bağlı olduğu yüz artık yok ya da aynı referans harfi başka parçada da var`, "warn");
    const ext = fmt === "iges" ? "igs" : fmt;
    if (await download(r.data, `${safe(name)}.${ext}`)) log(`${safe(name)}.${ext} kaydedildi (${(r.data.size / 1024).toFixed(1)} KB)`, "result");
  } catch (e) {
    const msg = await refused(e);
    log(`Dışa aktarma hatası: ${msg}`, "err");
  }
}

// ---------- drawings: .cadrun (.kadran and .ocad until December 2026), DXF (written and read on the server) and DWG (converted here from and to DXF) ----------
function convert(bytes, toDwg) {
  const base = `${process.env.PUBLIC_URL || ""}/dwg/`, w = new Worker(`${base}worker.js`);
  return new Promise((res, rej) => {
    w.onmessage = ({ data }) => (data.error ? rej(new Error(data.error)) : res(data.out));
    w.onerror = (e) => rej(new Error(e.message || "DWG çeviricisi çalışmadı"));
    w.postMessage({ url: new URL(`${base}cadrun_dwg.wasm`, window.location.href).href, bytes, toDwg }, [bytes.buffer]);
  }).finally(() => w.terminate());
}

// → { doc, notes }
export async function readDrawing(file, beside = []) {
  const name = file.name.replace(/\.[^.]+$/, ""), head = new TextDecoder("latin1").decode(await file.slice(0, 6).arrayBuffer());
  // templates and backups are drawings under another name: go by what is inside
  const ext = /^AC10\d\d$|^AC1\.|^AC2\./.test(head) ? "dwg" : extOf(file.name);
  if (["bak", "sv$", "zs$", "ac$", "dwt", "dws"].includes(ext) && head === "{\"app\"") return readDrawing(new File([file], `${name}.cadrun`));
  if (["cadrun", "kadran", "ocad", "json"].includes(ext)) { const { cloudId, ...doc } = JSON.parse(await file.text()); return { doc: { ...newDoc(), ...doc }, notes: [] }; }
  if (ext === "zip") {
    const F = await unpack([file]), main = F.find((f) => /\.(dwg|dxf|dwt|cadrun|kadran|ocad)$/i.test(f.name));
    if (!main) throw new Error("ZIP içinde DWG, DXF veya .cadrun dosyası yok");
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

export async function saveDrawing(open, fmt, version) {
  const doc = drawnAlone(open);
  const dwg = fmt === "dwg" || fmt === "dwt";
  const own = safe(shownName(open));
  let name = `${own}.${fmt}`;
  const notes = [], drawing = name;
  if (fmt === "cadrun") { if (await download(JSON.stringify({ app: "CADRUN", version: 1, ...pack(doc) }), name, "application/json")) log(`${name} kaydedildi`, "result"); return; }
  setState({ building: true });
  try {
    const pics = await picturesOf(pack(doc)), r = await axios.post(`${API}/dxf/export`, { ...exportDoc(doc, pics), version }, { responseType: "arraybuffer" });
    let data = new Uint8Array(r.data);
    if (dwg) data = await convert(data, true);
    if (pics.size) {
      const { zipSync } = await zipper();
      data = zipSync({ [drawing]: data, ...Object.fromEntries([...pics.values()].map((p) => [p.name, [p.bytes, { level: 0 }]])) });
      name = `${own}_${fmt}.zip`;
      notes.push(`${pics.size} resim çizimin yanında ayrı dosyadır. Alıcı ZIP'i bir klasöre açıp ${drawing} dosyasını açmalı.`);
    }
    if (!(await download(new Blob([data]), name))) return;
    log(`${name} kaydedildi (${pack(doc).entities.length} nesne${version ? `, ${version === "12" ? "R12" : `AutoCAD ${version}`}` : ""})`, "result");
    if (version === "12") notes.push("R12 biçimi ölçü ve tarama çeşitlerini tanımaz; bunlar çizgiye bölünmüş olabilir");
  } catch (e) {
    if (dwg) return log(`DWG yazılamadı: ${detail(e)}`, "err");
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

const dataURL = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
// Browsers do not show TIFF
async function fromTiff(file) {
  const { default: UTIF } = await import("three/examples/jsm/libs/utif.module.js"), buf = await file.arrayBuffer(), pages = UTIF.decode(buf), page = pages[0];
  if (!page) throw new Error("TIFF dosyasında resim yok");
  UTIF.decodeImage(buf, page, pages);
  const c = document.createElement("canvas"); c.width = page.width; c.height = page.height;
  c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(UTIF.toRGBA8(page)), page.width, page.height), 0, 0);
  return c.toDataURL("image/png");
}
export async function readImage(file) {
  // told by the name and the content: Windows does not know the type of every picture, and an SVG without it is not shown
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer()).join(), tiff = head === "73,73,42,0" || head === "77,77,0,42";
  const type = TYPES[extOf(file.name)] || file.type, src = tiff ? await fromTiff(file) : await dataURL(type === file.type ? file : new Blob([file], { type }));
  const i = new Image();
  await new Promise((res, rej) => { i.onload = res; i.onerror = () => rej(new Error("bu dosya resim olarak açılamadı; PNG, JPG, SVG, BMP, GIF, WebP ya da TIFF seçin")); i.src = src; });
  return { src, name: file.name, w: i.naturalWidth || 100, h: i.naturalHeight || 100 };
}

// A picture for the title block, small enough to travel in every drawing
export async function readLogo(file) {
  const { src, w, h } = await readImage(file), vector = /svg/.test(file.type) || /\.svg$/i.test(file.name), k = vector ? 900 / Math.max(w, h) : Math.min(1, 900 / Math.max(w, h));
  const c = document.createElement("canvas"), i = new Image(), ctx = c.getContext("2d");
  i.src = src; await i.decode().catch(() => {});
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  ctx.drawImage(i, 0, 0, c.width, c.height);
  let out = c.toDataURL("image/png");
  if (out.length > 5e5) { ctx.globalCompositeOperation = "destination-over"; ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, c.width, c.height); out = c.toDataURL("image/jpeg", 0.88); }
  return { src: out, w: c.width, h: c.height };
}

export function projectData() {
  return { app: "CADRUN", version: 1, ...pack(getState().doc) };
}

// The drawing as bare lines in mm, for plotters
export async function savePLT(open) {
  const { writePLT } = await import("./plt"), { plainLines } = await import("./plot"), doc = pack(open), name = safe(shownName(open)), r = plainLines(doc);
  if (!r.lines.length) return log("Kaydedilecek çizgi yok", "err");
  const { text, pens } = writePLT(r.lines);
  if (!(await download(text, `${name}.plt`, "application/vnd.hp-hpgl"))) return;
  log(`${name}.plt kaydedildi (1:1, ${r.lines.length} çizgi, ${pens} kalem)`, "result");
  if (r.texts) log(`PLT uyarısı: ${r.texts} metin aktarılmadı. Gerekiyorsa PDF kullanın.`, "warn");
}

const READ = {
  pdf: async (file) => {
    const { fromPDF } = await import("./readers"), { textWidth } = await import("./font"), fd = new FormData();
    fd.append("file", file, "a.pdf");
    return fromPDF((await axios.post(`${API}/pdf/import`, fd)).data, (t, h) => textWidth(t, h));
  },
  svg: async (file) => (await import("./readers")).fromSVG(await file.text()),
  plt: async (file) => (await import("./plt")).readPLT(new TextDecoder("latin1").decode(await file.arrayBuffer())),
  points: async (file) => (await import("./readers")).fromPoints(await file.text()),
};

// A file of solids: { parts, components, notes }, and `one` where it holds a single part that stands in its own place
export async function readSolid(file, beside = []) {
  const fd = new FormData(); fd.append("file", file); beside.forEach((f) => fd.append("beside", f));
  const got = (await axios.post(`${API}/cad/assembly`, fd)).data, [c, more] = got.components, F = got.parts[c.params.part].features;
  const home = c.params.m.every((v, i) => Math.abs(v - (i % 5 ? 0 : 1)) < 1e-12);
  return { ...got, one: !more && home && F.length === 1 && F[0].type === "imported" ? F[0].params : null, own: got.parts[c.params.part] };
}

// Sizes, tolerances and face colours of a file that came in as one body go with it
function bringOwn(p) {
  if (p.info) { setState((s) => ({ doc: { ...s.doc, info: merged(s.doc.info, p.info) }, selInfo: null })); log(`Dosyadan okundu: ${countOf(p.info)}`, "result"); }
  if (!p.pmi && !p.paint && !p.color) return;
  const old = p.features[0].id, f = getState().selectedFeature, name = (n) => (n.startsWith(`${old}/`) ? f + n.slice(old.length) : n);
  const turn = (q) => ({ ...q, ...(q.f ? { f: name(q.f) } : { e: q.e.map(name).sort() }) });
  setState((s) => ({ doc: { ...s.doc, ...(p.pmi ? { pmi: [...(s.doc.pmi || []), ...p.pmi.map((e) => ({ ...e, id: uid("m"), refs: e.refs.map(turn) }))] } : {}), ...(p.color ? { looks: { ...s.doc.looks, [f]: { k: "paint", color: p.color } } } : {}), ...(p.paint ? { paint: [...(s.doc.paint || []), ...p.paint.map((q) => ({ ...q, ref: turn(q.ref) }))] } : {}) } }));
  if (p.pmi) log(`${p.pmi.length} ölçü, tolerans ve referans okundu`, "result");
}

// An opened file never takes the place of another drawing
const ownTab = () => { if (!untouched()) newTab(); };

export async function importFile(file, open = false, beside = []) {
  if (!file) return;
  const ext = extOf(file.name), kind = kindOf(file.name), base = file.name.replace(/\.[^.]+$/, "");
  if (!kind) return log(refusal(file.name), "err");
  const { addFeature } = await import("./commands3d"), fit3d = () => setState({ zoomFit3d: Date.now() });
  setState({ building: true });
  try {
    if (kind === "brep") {
      log(`${file.name} okunuyor...`);
      const parts = isNative(file.name) ? beside.filter((f) => isNative(f.name)) : [];
      const got = await readSolid(file, parts);
      if (open) { ownTab(); if (untouched()) setState((s) => ({ doc: { ...s.doc, name: got.name || base, startAs: undefined }, dirty: false })); }
      if (got.one) { addFeature("imported", got.one, got.name || base); bringOwn(got.own); }
      else { const { addAssembly } = await import("./commandsAsm"); addAssembly(got, got.name || base); }
      if (got.notes.length) log(got.notes.join(", "), "warn");
      fit3d();
      return got.used;
    } else if (kind === "mesh") {
      const positions = await loadMesh(file, ext), tris = positions.length / 9;
      if (!tris) throw new Error("Dosyada üçgen bulunamadı");
      addFeature("mesh", { positions, format: ext.toUpperCase(), triangles: tris }, base);
      log(`${tris} üçgenli mesh yüklendi. Delik açmak ya da kesmek için MESHTOSOLID komutuyla katıya çevirin.`, "warn");
      fit3d();
    } else if (kind === "drawing") {
      log(`${file.name} okunuyor...`);
      const { doc, notes } = await readDrawing(file, beside);
      if (open) { ownTab(); resetDoc(doc); }
      else {
        const { mergeDefs } = await import("./commandsDraft"), known = getState().doc.layers.length;
        commit((d) => { const m = mergeDefs(d, doc, base); return { ...m.doc, entities: [...d.entities, ...m.fix(doc.entities)] }; });
        log(`${getState().doc.layers.length - known} yeni katman eklendi`);
      }
      setState({ mode: "2d", zoomFit2d: Date.now() });
      log(`${file.name} ${open ? "açıldı" : "eklendi"}: ${doc.entities.length} nesne, ${Object.keys(doc.blocks).length} blok${open && doc.layouts ? `, ${doc.layouts.length} pafta` : ""}`, "result");
      if (notes.length) log(`Aktarılamayan ya da yaklaşık aktarılan: ${notes.join(", ")}`, "warn");
    } else if (READ[kind]) {
      log(`${file.name} okunuyor...`);
      const { entities, layers, notes } = await READ[kind](file);
      if (!entities.length) throw new Error(notes.length ? `Alınabilecek çizgi yok: ${notes.join(", ")}` : "Dosyada alınabilecek çizgi yok");
      if (open) { ownTab(); resetDoc({ ...newDoc(), name: base }); }
      const known = new Set(getState().doc.layers.map((l) => l.name));
      commit((d) => ({ ...d, layers: [...d.layers, ...layers.filter((l) => !known.has(l.name))], entities: [...d.entities, ...entities] }));
      setState({ mode: "2d", zoomFit2d: Date.now() });
      log(`${file.name} ${open ? "açıldı" : "eklendi"}: ${entities.length} nesne, ${layers.length} katman`, "result");
      if (notes.length) log(`Aktarılamayan: ${notes.join(", ")}`, "warn");
    } else if (kind === "nc") {
      await (await import("./commandsCam")).showProgram(file);
    } else if (kind === "image") {
      runtime.imageDraft = await readImage(file);
      setState({ mode: "2d" });
      const { run } = await import("./engine");
      run("IMAGEPLACE");
    } else {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.entities)) throw new Error("bu bir CADRUN çizimi değil");
      ownTab();
      resetDoc({ ...data, cloudId: null, ...(file.path ? { name: base } : {}) }, { file: file.path || null });
      (await import("./session")).showAs(getState().doc);
      log(`${file.name} açıldı`, "result");
    }
  } catch (e) {
    log(`${file.name} açılamadı: ${detail(e)}`, "err");
  } finally {
    setState({ building: false });
  }
}

// Files picked or dropped together: a drawing with its pictures, an assembly with its parts, or several files one after the other
export async function openFiles(files, open) {
  const zips = files.filter((f) => extOf(f.name) === "zip"), packed = new Set();
  for (const z of zips) { // a ZIP is a drawing with its pictures, unless there are models in it
    const inside = await unpack([z]).catch(() => []);
    if (inside.some((f) => kindOf(f.name) === "brep")) {
      inside.forEach((f) => packed.add(f));
      files = [...files.filter((f) => f !== z), ...inside.filter((f) => kindOf(f.name))];
    }
  }
  const pics = files.filter((f) => isPicture(f.name));
  let rest = files.filter((f) => !isPicture(f.name)), first = true;
  if (!rest.length) { if (files.length > 1) log("Resimler tek tek eklenir; ilki yerleştiriliyor", "warn"); return importFile(files[0], false); }
  // an assembly packed without its parts places nothing; the STEP file packed beside it holds them all
  const whole = rest.find((f) => packed.has(f) && ["step", "stp"].includes(extOf(f.name)));
  const empty = rest.filter((f) => packed.has(f) && ["sldasm", "catproduct", "iam", "asm"].includes(extOf(f.name)));
  if (whole && empty.length && rest.filter((f) => isNative(f.name)).length === empty.length) {
    log(`${empty.map((f) => f.name).join(", ")} parça dosyaları olmadan gelmiş, ZIP'teki ${whole.name} açılıyor`, "warn");
    rest = rest.filter((f) => !empty.includes(f));
  }
  const native = rest.filter((f) => isNative(f.name)), main = native.find((f) => mayHoldParts(f.name) && extOf(f.name) !== "prt") || native.find((f) => mayHoldParts(f.name));
  if (main && native.length > 1) {
    const used = await importFile(main, open, native.filter((f) => f !== main));
    first = false;
    // of a whole project in a ZIP only the assembly is wanted, not the parts it has no use for
    const idle = used ? native.filter((f) => packed.has(f) && !used.includes(f.name)) : [];
    if (idle.length) log(`ZIP'teki ${idle.length} dosya bu montajda kullanılmıyor, eklenmedi: ${idle.slice(0, 5).map((f) => f.name).join(", ")}${idle.length > 5 ? " ..." : ""}`, "warn");
    // what else the assembly did not take in is opened on its own, but not the loose parts of one that could not be read
    rest = rest.filter((f) => !idle.includes(f));
    // the same assembly saved as STEP beside it would come a second time
    const twice = used && packed.has(main) ? rest.filter((f) => packed.has(f) && ["step", "stp"].includes(extOf(f.name))) : [];
    if (twice.length) log(`${main.name} kendi parçalarından açıldı; ZIP'teki ${twice.map((f) => f.name).join(", ")} ayrıca eklenmedi`);
    rest = rest.filter((f) => !twice.includes(f));
    rest = rest.filter((f) => f !== main && (used ? !used.includes(f.name) : extOf(main.name) === "prt" || !isNative(f.name)));
  }
  for (const f of rest) { await importFile(f, open && first, pics); first = false; }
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
