// External references follow their files: a changed file is read again while the drawing is open.
import { getState, setState, log } from "./store";
import { isActive } from "./engine";
import { readLinked } from "./files";
import { readDrawing } from "./io";
import { asBlock, putFile } from "./commandsDraft";

const xrefs = () => Object.entries(getState().doc.blocks || {}).filter(([, b]) => b.xref && b.link);
// Puts the content of a file into the reference `name`. Not a step of the undo history: the file is what counts.
export async function reload(name, file, link) {
  const b = asBlock((await readDrawing(file)).doc);
  setState((s) => (s.doc.blocks[name]?.link === link ? { doc: putFile(s.doc, b, name, { xref: file.name, link, stamp: file.lastModified }), dirty: true } : {}));
}
let busy = false;
const failed = new Map();
export async function checkXrefs({ ask = false, force = false } = {}) {
  if (busy || (isActive() && !force)) return 0;
  busy = true;
  let n = 0;
  try {
    for (const [name, b] of xrefs()) {
      const r = await readLinked(b.link, ask);
      if (r.state === "ask" && r.first) log(`"${name}" dış referansı için dosya izni gerekli: XREF → Yenile`, "warn");
      if (r.state === "gone" && ask) log(`"${name}" dosyası (${b.xref}) bulunamadı. XREF → Ekle ile yeniden seçin.`, "warn");
      if (!r.file || (!force && r.file.lastModified === b.stamp) || (!force && failed.get(b.link) === r.file.lastModified)) continue;
      if (isActive() && !force) break; // a command was started meanwhile
      try { await reload(name, r.file, b.link); failed.delete(b.link); n++; log(`"${name}" dış referansı yenilendi`, "result"); }
      catch (e) { failed.set(b.link, r.file.lastModified); log(`"${name}" yenilenemedi: ${e.response?.data?.detail || e.message}`, "err"); } // perhaps still being written: tried again when it changes
    }
  } finally { busy = false; }
  return n;
}
// Looks after the files while the program is open
export function watchXrefs(every = 5000) {
  const look = () => { if (document.visibilityState === "visible") checkXrefs().catch(() => {}); }, t = setInterval(look, every);
  window.addEventListener("focus", look);
  return () => { clearInterval(t); window.removeEventListener("focus", look); };
}
