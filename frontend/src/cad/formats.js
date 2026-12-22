// The kinds of files the program opens and saves.
import { MESH_EXT } from "./meshfiles";

export const OPENS = [
  { l: "OpenCAD çizimi", ext: ["ocad", "json"], kind: "own" },
  { l: "AutoCAD / ZWCAD çizimi, şablonu ve yedekleri", ext: ["dwg", "dxf", "dwt", "dws", "bak", "sv$", "zs$", "ac$"], kind: "drawing" },
  { l: "Resimleriyle çizim", ext: ["zip"], kind: "drawing" },
  { l: "PDF ve Illustrator çizimi", ext: ["pdf", "ai"], kind: "pdf" },
  { l: "SVG", ext: ["svg"], kind: "svg" },
  { l: "Plotter dosyası (HPGL)", ext: ["plt", "hpgl", "hpg", "hgl"], kind: "plt" },
  { l: "Nokta listesi", ext: ["csv", "txt", "xyz", "asc", "pts"], kind: "points" },
  { l: "Resim", ext: ["png", "jpg", "jpeg", "bmp", "gif", "webp"], kind: "image" },
  { l: "STEP parça ve montaj", ext: ["step", "stp", "p21", "stpz", "stepz", "gz"], kind: "brep" },
  { l: "IGES", ext: ["iges", "igs"], kind: "brep" },
  { l: "BREP (OpenCASCADE)", ext: ["brep", "brp"], kind: "brep" },
  { l: "FreeCAD belgesi", ext: ["fcstd"], kind: "brep" },
  { l: "SolidWorks parça ve montaj", ext: ["sldprt", "sldasm"], kind: "brep" },
  { l: "CATIA V5 parça", ext: ["catpart"], kind: "brep" },
  { l: "NX parça ve montaj", ext: ["prt"], kind: "brep" },
  { l: "Inventor, Solid Edge, Rhino", ext: ["ipt", "iam", "par", "psm", "asm", "3dm"], kind: "brep" },
  { l: "Parasolid ve ACIS", ext: ["x_t", "x_b", "xmt_txt", "xmt_bin", "sat", "sab"], kind: "brep" },
  { l: "Üçgen ağ (mesh)", ext: MESH_EXT, kind: "mesh" },
];
export const extOf = (n) => n.split(".").pop().toLowerCase();
export const kindOf = (name) => OPENS.find((f) => f.ext.includes(extOf(name)))?.kind;
export const IMPORT_ACCEPT = OPENS.flatMap((f) => f.ext).map((e) => `.${e}`).join(",");
// Files of closed programs, read on the server; an assembly among them needs its part files with it
const NATIVE = ["sldprt", "sldasm", "catpart", "prt", "ipt", "iam", "par", "psm", "asm", "3dm", "x_t", "x_b", "xmt_txt", "xmt_bin", "sat", "sab"];
export const isNative = (name) => NATIVE.includes(extOf(name));
export const mayHoldParts = (name) => ["sldasm", "iam", "asm", "prt"].includes(extOf(name));
export const isPicture = (name) => kindOf(name) === "image";

// Files of other programs that keep their contents to themselves: what to do instead
export const CLOSED = {
  slddrw: "SolidWorks", catproduct: "CATIA", catdrawing: "CATIA", cgr: "CATIA", model: "CATIA V4", idw: "Inventor", f3d: "Fusion", jt: "JT", "3dxml": "3DXML", skp: "SketchUp", z3prt: "ZW3D", z3asm: "ZW3D", z3: "ZW3D",
};
const FLAT = { dwf: "DWF", dwfx: "DWF", dgn: "MicroStation DGN" };
export function refusal(name) {
  const e = extOf(name), app = CLOSED[e];
  if (e === "catproduct") return "CATIA montajının (.CATProduct) yerleşimi okunamıyor. Parçalarını (.CATPart) tek tek açabilir ya da montajı CATIA'da STEP (.stp) olarak kaydedip yerleşimiyle açabilirsiniz.";
  if (app) return `.${e} (${app}) dosyaları henüz doğrudan açılmıyor. Kendi programında ${/drw$|drawing$|^idw$/.test(e) ? "DWG ya da DXF" : "STEP (.stp)"} olarak kaydedip o dosyayı açın; STEP'te parça ve montaj yerleşimi korunur.`;
  if (FLAT[e]) return `.${e} (${FLAT[e]}) dosyaları açılmıyor. DWG, DXF ya da PDF olarak kaydedip o dosyayı açın.`;
  return `Desteklenmeyen biçim: .${e}`;
}

// AutoCAD versions a DXF or DWG can be saved for; R12 is what old laser and plasma machines read
export const VERSIONS = [["2018", "AutoCAD 2018 ve sonrası"], ["2013", "AutoCAD 2013"], ["2010", "AutoCAD 2010"], ["2007", "AutoCAD 2007"], ["2004", "AutoCAD 2004"], ["2000", "AutoCAD 2000"], ["12", "R12 (eski lazer ve plazma tezgâhları)"]];
export const SAVES = [
  { g: "2B çizim", list: [["ocad", "OpenCAD çizimi", "Her şey korunur"], ["dwg", "DWG", "AutoCAD, ZWCAD"], ["dxf", "DXF", "CAD programları, lazer, plazma"], ["dwt", "DWT", "AutoCAD, ZWCAD şablonu"], ["pdf", "PDF", "Paftanın çıktısı"], ["svg", "SVG", "Web, Illustrator, Inkscape"], ["plt", "PLT (HPGL)", "Plotter, folyo kesici"], ["png", "PNG", "Paftanın resmi"]] },
  { g: "3B model", list: [["step", "STEP", "SolidWorks, CATIA, NX ve öbür CAD programları"], ["iges", "IGES", "Eski CAD programları"], ["brep", "BREP", "FreeCAD, OpenCASCADE"], ["stl", "STL", "3B yazıcı"], ["3mf", "3MF", "3B yazıcı, birim ve adlarla"], ["obj", "OBJ", "Görselleştirme"], ["ply", "PLY", "Üçgen ağ programları"], ["glb", "GLB (glTF)", "Web ve sunum"]] },
];
