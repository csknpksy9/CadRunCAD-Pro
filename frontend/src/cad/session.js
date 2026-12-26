// What is open: starting something new, saving, closing, and what is left of work that was never saved.
import { getState, setState, subscribe, log, resetDoc, newDoc, runtime, newTab, switchTab, closeTab, tabDoc, tabDirty, untouched, goSpace } from "./store";
import { keepWork, dropWork, dropAll, dropLeft, leftWork } from "./autosave";
import { cancel, isActive, run } from "./engine";
import { layoutsOf, pack } from "./spaces";
import { saveCloud, saveOpen, saveProject } from "./io";

// ---------- something new ----------
const KINDS = {
  part: { name: "Parça", ui: { mode: "3d", ribbon: "3b" }, tip: "Yeni parça. Bir düzlem seçip TASLAK ile çizmeye başlayın ya da hazır bir katı ekleyin." },
  asm: { name: "Montaj", ui: { mode: "3d", ribbon: "montaj" }, tip: "Yeni montaj. Montaj sekmesindeki Parça Ekle ile parçaları getirin." },
  sheet: { name: "Resim", ui: { mode: "2d", ribbon: "teknik" }, tip: "Yeni teknik resim paftası. Antet bilgileri için antete çift tıklayın." },
  flat: { name: "Çizim", ui: { mode: "2d", ribbon: "giris", area: "2d" }, tip: "Yeni 2B çizim" },
};
const freshName = (word) => { const used = new Set(getState().tabs.map((t) => tabDoc(t.id)?.name)); let i = 1; while (used.has(`${word}${i}`)) i++; return word + i; };
// The way a drawing is shown when it opens: as it was started, and older files by what is in them
export function showAs(doc) {
  const kind = doc.startAs || (doc.features?.some((f) => f.type === "component") ? "asm" : doc.features?.length ? "part" : "flat");
  setState({ ...KINDS[kind].ui, zoomFit2d: Date.now(), zoomFit3d: Date.now() });
  if (kind === "sheet") goSpace({ kind: "layout", id: layoutsOf(getState().doc)[0].id });
}
export function startNew(kind) {
  if (isActive()) cancel(true);
  const name = untouched() && getState().doc.name.replace(/\d+$/, "") === KINDS[kind].name ? getState().doc.name : freshName(KINDS[kind].name);
  if (!untouched()) newTab();
  resetDoc({ ...newDoc(), name, startAs: kind });
  setState({ dialog: null });
  showAs(getState().doc);
  log(KINDS[kind].tip);
}
// A technical drawing of a model that is already open
export function drawOf(tab) { switchTab(tab); setState({ dialog: null }); run("VIEWBASE"); }

// ---------- saving ----------
// whole: the document itself, also while a part of it is open
export async function save(whole = false) {
  const { file, doc } = getState();
  if (!file && runtime.signedIn) {
    try { await saveCloud(); return true; } catch (e) { log(`Buluta kaydedilemedi: ${e.response?.data?.detail || e.message}`, "err"); return false; }
  }
  if (!file && runtime.authEnabled && !doc.cloudId) log("Dosya olarak kaydediliyor. Buluta kaydetmek için Google ile giriş yapın.");
  return whole ? saveProject() : saveOpen();
}

// ---------- closing ----------
// Asks about the tabs that hold unsaved work. False: the user wants to stay, or something could not be saved.
async function settle(ids) {
  const open = ids.filter(tabDirty);
  if (!open.length) return true;
  if (getState().leaving) return false; // the question is already there
  const answer = await new Promise((res) => setState({ leaving: { names: open.map((id) => tabDoc(id).name), answer: res } }));
  setState({ leaving: null });
  if (answer === "save") for (const id of open) {
    if (isActive()) cancel(true);
    switchTab(id);
    if (!(await save(true)) || tabDirty(id)) { log("Kaydedilmediği için kapatılmadı", "warn"); return false; }
  }
  return answer === "save" || answer === "drop";
}
export async function closeDoc(id = getState().activeTab) {
  if (!(await settle([id]))) return;
  if (isActive()) cancel(true);
  if (getState().tabs.length > 1) return closeTab(id);
  resetDoc(newDoc());
  setState({ mode: "2d", ribbon: "giris", area: "2d", dialog: "start" });
}

const desktop = () => window.pywebview?.api;
let gone = false; // the window closes with the user's consent: nothing is kept any more
async function leave() {
  desktop().close_heard();
  if (!(await settle(getState().tabs.map((t) => t.id)))) return;
  gone = true;
  Object.values(waiting).forEach(clearTimeout);
  await Promise.race([dropAll().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  desktop().quit();
}

// ---------- work that is not saved yet ----------
const waiting = {}, kept = new Map(); // tab → timer; tab → the drawing that is kept
let failed = false, effort = 0; // effort: how long writing the drawing down stops everything else, in ms; a heavy one is kept less often
async function keep(tab, doc, file) {
  delete waiting[tab];
  try {
    const t = performance.now(), text = JSON.stringify(pack(doc));
    effort = performance.now() - t;
    await keepWork(tab, { name: doc.name, file, doc: text });
    // saved, closed or thrown away while it was being written
    if (gone || !tabDirty(tab)) await dropWork(tab);
    failed = false;
  } catch (e) {
    if (!failed) log(`Kurtarma kaydı yapılamıyor (${e?.message || e}). Çizimi sık sık kaydedin.`, "warn");
    failed = true;
  }
}
function watch() {
  const { tabs, file, activeTab, doc } = getState();
  if (gone) return;
  for (const id of [...kept.keys()]) if (!tabs.some((t) => t.id === id) || !tabDirty(id)) { clearTimeout(waiting[id]); delete waiting[id]; kept.delete(id); dropWork(id).catch(() => {}); }
  if (tabDirty(activeTab) && kept.get(activeTab) !== doc) {
    kept.set(activeTab, doc);
    clearTimeout(waiting[activeTab]);
    waiting[activeTab] = setTimeout(() => keep(activeTab, doc, file), Math.max(800, 30 * effort));
  }
  const any = tabs.some((t) => tabDirty(t.id));
  if (any !== told && desktop()?.unsaved) { told = any; desktop().unsaved(any); }
}
let told = false;

export async function findLeft() {
  const show = async () => setState({ left: await leftWork() });
  try { await show(); setTimeout(() => show().catch(() => {}), 1500); } catch (e) { console.warn(e); } // a window that was just reloaded lets go of its work a moment later
}
export async function openLeft(r) {
  const doc = JSON.parse(r.doc);
  if (!untouched()) newTab();
  resetDoc({ ...doc, cloudId: null }, { dirty: true, file: r.file || null });
  setState({ dialog: null, left: getState().left.filter((x) => x !== r) });
  showAs(getState().doc);
  log(`"${doc.name}" kurtarıldı. Henüz kaydedilmedi; Ctrl+S ile kaydedin.`, "warn");
  const { activeTab } = getState();
  await keepWork(activeTab, { name: doc.name, file: r.file, doc: r.doc }); // first here, only then gone from there
  await dropLeft(r.key);
}
export async function forget(r) { await dropLeft(r.key); setState({ left: getState().left.filter((x) => x !== r) }); }

let begun = false;
export function begin() {
  if (begun) return;
  begun = true;
  setState({ dialog: "start" });
  findLeft();
  subscribe(watch);
  window.cadrunClose = leave;
  window.addEventListener("pywebviewready", watch);
  window.addEventListener("beforeunload", (e) => { if (!gone && getState().tabs.some((t) => tabDirty(t.id))) { e.preventDefault(); e.returnValue = ""; } });
}
