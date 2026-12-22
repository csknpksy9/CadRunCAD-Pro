// Files that stay linked to the drawing: where the browser allows it, a picked file can be read again later by itself.
import { store } from "./autosave";
import { pickFile } from "./io";
import { uid } from "./geom";

const live = new Map(), asked = new Set(); // link id → file handle; links waiting for permission
export const canWatch = () => typeof window.showOpenFilePicker === "function";

// → { file, link } ; link is missing where files cannot be read again
export async function pickLinked(accept) {
  if (!canWatch()) return { file: await pickFile(accept) };
  try {
    const [h] = await window.showOpenFilePicker({ types: [{ description: "Çizim", accept: { "application/octet-stream": accept.split(",") } }], excludeAcceptAllOption: false });
    const link = uid("f");
    live.set(link, h);
    await store("readwrite", (o) => o.put(h, `file:${link}`)).catch(() => {});
    return { file: await h.getFile(), link };
  } catch (e) {
    if (e.name === "AbortError") return {};
    return { file: await pickFile(accept) };
  }
}
async function handleOf(link) {
  if (!live.has(link)) live.set(link, (await store("readonly", (o) => o.get(`file:${link}`)).catch(() => null)) || null);
  return live.get(link);
}
// The linked file as it is now, or { state: "gone" | "ask" }. With `ask` the browser may put its question to the user.
export async function readLinked(link, ask = false) {
  const h = await handleOf(link);
  if (!h) return { state: "gone" };
  const q = { mode: "read" };
  let p = h.queryPermission ? await h.queryPermission(q) : "granted";
  if (p === "prompt" && ask) p = await h.requestPermission(q).catch(() => "denied");
  if (p !== "granted") { const first = !asked.has(link); asked.add(link); return { state: "ask", first }; }
  asked.delete(link);
  try { return { file: await h.getFile() }; } catch { return { state: "gone" }; }
}
