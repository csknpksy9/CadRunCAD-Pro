// Command prediction: which commands usually follow the last one, first by common practice, then by what this user does.
import { getState, runtime, setState } from "./store";
import { log } from "./store";
import { register, resolveName } from "./engine";
import { MENUS, RIBBON, toolsOf } from "./menus";

const KEY = "ocad.next", ON = "ocad.predict";
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* only for this visit */ } };
// What people usually do next; the first of a list counts most
const USUAL = {
  SKETCH3D: "LINE RECTANG CIRCLE ARC INK", SKETCHEDIT: "DIMLINEAR LINE TRIM SKETCHCLOSE", SKETCHCLOSE: "EXTRUDE EXTRUDECUT REVOLVE SWEEP LOFT",
  LINE: "LINE TRIM DIMLINEAR FILLET OFFSET", RECTANG: "CIRCLE DIMLINEAR TRIM OFFSET FILLET", CIRCLE: "DIMDIAMETER LINE CIRCLE TRIM ARRAY", ARC: "LINE TRIM DIMRADIUS MIRROR", TRIM: "TRIM DIMLINEAR EXTEND FILLET", OFFSET: "TRIM OFFSET EXTEND", INK: "DIMLINEAR AUTOCONSTRAIN TRIM",
  DIMLINEAR: "DIMLINEAR DIMDIAMETER DIMRADIUS DIMTOL PLOT", DIMDIAMETER: "DIMLINEAR DIMRADIUS DIMTOL", DIMRADIUS: "DIMLINEAR DIMDIAMETER",
  EXTRUDE: "SKETCH3D FILLETEDGE HOLE SHELL CHAMFEREDGE", EXTRUDECUT: "LINEARPATTERN CIRCULARPATTERN SKETCH3D FILLETEDGE", REVOLVE: "SKETCH3D FILLETEDGE EXTRUDECUT CIRCULARPATTERN", HOLE: "HOLE LINEARPATTERN CIRCULARPATTERN THREAD3D", FILLETEDGE: "FILLETEDGE CHAMFEREDGE SHELL MASSPROP EXPORTSTEP", CHAMFEREDGE: "FILLETEDGE EXPORTSTEP VIEWBASE", SHELL: "RIB MOUNTBOSS LIP FILLETEDGE",
  SHEETBASE: "SHEETFLANGE SHEETMITER EXTRUDECUT SHEETHEM SHEETFLAT", SHEETFLANGE: "SHEETFLANGE SHEETCORNER SHEETRELIEF SHEETFLAT", SHEETMITER: "SHEETFLAT EXTRUDECUT SHEETBREAK", SHEETUNFOLD: "SKETCH3D EXTRUDECUT HOLE SHEETFOLD", SHEETFOLD: "SHEETFLAT SHEETBENDTABLE", SHEETRIP: "SHEETINSERTBENDS", SHEETINSERTBENDS: "SHEETFLAT SHEETFLANGE", SHEETFLAT: "EXPORTDXF VIEWBASE", PROFILE: "SURFTRIM ENDCAP GUSSET CUTLIST", SURFTRIM: "SURFTRIM SURFKNIT CUTLIST",
  INSERTPART: "MATE INSERTPART MOVE3D INTERFERE", MATE: "MATE DRAGPART INTERFERE", ASSEMBLY: "INSERTPART NEWPART MATE", IMPORT: "MEASURE3D MESHREPAIR MOVEFACE VIEWBASE", MESHREPAIR: "MESHREDUCE MESHSOLID MESHINFO", PMIAUTO: "PMIEDIT PMIGTOL PMIROUGH", VIEWBASE: "DIMLINEAR SECTIONVIEW DETAILVIEW PLOT",
};
const REST = { "2d": "LINE CIRCLE RECTANG DIMLINEAR TRIM", "3d": "SKETCH3D EXTRUDE FILLETEDGE HOLE MEASURE3D" };
const SKIP = new Set(["U", "REDO", "2D", "3D", "HELP", "MANUAL", "QSAVE", "SAVEAS", "NEW", "OPEN", "ERASE", "ZE", "PMIPLACE", "SYMPLACE", "PREDICT"]);

let used = read(KEY, {}), last = null;
runtime.ran = (name) => {
  if (SKIP.has(name) || name.startsWith("-VIEW")) return;
  if (last) {
    const row = { ...used[last], [name]: (used[last]?.[name] || 0) + 1 };
    if (Object.values(row).some((n) => n > 60)) for (const k of Object.keys(row)) row[k] = Math.floor(row[k] / 2); // older habits fade
    used = { ...used, [last]: Object.fromEntries(Object.entries(row).filter(([, n]) => n > 0)) };
    write(KEY, used);
  }
  last = name;
  if (getState().predict) setState({ predicted: name });
};
const face = new Map(); // command → [label, icon] as on the ribbon, or its words in a menu
for (const r of Object.values(RIBBON)) for (const p of r.panels) for (const [c, l, icon] of toolsOf(p)) if (!face.has(c)) face.set(c, [l, icon]);
for (const m of MENUS) for (const i of m.items) if (i.c && !face.has(i.c)) face.set(i.c, [i.l.replace(/\s*\(.*\)|\.\.\.$/g, ""), "ChevronRight"]);

// The likely next commands, best first: [[command, label, icon]]
export function likely(after = last, n = 6, own = used) {
  const { mode, doc } = getState(), sketch = doc.space?.kind === "sketch", score = new Map(), put = (c, v) => score.set(c, (score.get(c) || 0) + v);
  (USUAL[after] || "").split(" ").forEach((c, i) => c && put(c, 3 - i * 0.4));
  Object.entries(own[after] || {}).forEach(([c, k]) => put(c, 2 * k));
  REST[sketch ? "2d" : mode].split(" ").forEach((c, i) => put(c, 0.3 - i * 0.05));
  if (sketch) put("SKETCHCLOSE", 0.9);
  return [...score].filter(([c]) => resolveName(c) && face.has(c)).sort((a, b) => b[1] - a[1]).slice(0, n).map(([c]) => [c, ...face.get(c)]);
}
export function setPredict(on) { setState({ predict: on, predicted: last }); write(ON, on); }
if (read(ON, false)) setState({ predict: true });
register("PREDICT", () => { setPredict(!getState().predict); log(getState().predict ? "Komut tahmini açık: sık kullandığınız sıradaki komutlar komut satırının üstünde görünür" : "Komut tahmini kapalı"); }, { alias: ["KOMUTTAHMINI", "COMMANDPREDICTION"], transparent: true });
