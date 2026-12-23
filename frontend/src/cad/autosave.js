// Unsaved work is kept in the browser's database until it is saved or thrown away on purpose. After a crash or a
// power cut it is offered at the start; it never opens by itself.
import { uid } from "./geom";

export function store(mode, fn) {
  return new Promise((res, rej) => {
    const o = indexedDB.open("opencad", 1);
    o.onupgradeneeded = () => o.result.createObjectStore("autosave");
    o.onerror = () => rej(o.error);
    o.onsuccess = () => {
      const t = o.result.transaction("autosave", mode, { durability: "strict" }), r = fn(t.objectStore("autosave"));
      t.oncomplete = () => { o.result.close(); res(r.result); };
      t.onerror = t.onabort = () => rej(t.error);
    };
  });
}

// Every window has its own records. A window holds a lock as long as it lives, so others leave its work alone.
const SESSION = uid("w"), LOCK = "opencad.window.";
const keyOf = (tab, session = SESSION) => `rec:${session}:${tab}`;
const locks = typeof navigator !== "undefined" && navigator.locks;
if (locks) locks.request(LOCK + SESSION, () => new Promise(() => {}));

export const keepWork = (tab, rec) => store("readwrite", (o) => o.put({ ...rec, when: Date.now() }, keyOf(tab)));
export const dropWork = (tab) => store("readwrite", (o) => o.delete(keyOf(tab)));
export const dropAll = () => store("readwrite", (o) => o.delete(IDBKeyRange.bound(`rec:${SESSION}:`, `rec:${SESSION}:\uffff`)));

// What versions until December 2026 kept: the last open drawing, saved or not
const OLD = "opencad.autosave.v1", BIG = "indexeddb";
async function oldWork() {
  const s = localStorage.getItem(OLD), doc = JSON.parse((s === BIG ? await store("readonly", (o) => o.get(OLD)) : s) || "null");
  return doc?.entities && (doc.entities.length || doc.features?.length || doc.layouts?.some((l) => l.entities?.length)) ? { key: OLD, name: doc.name, old: true, doc: JSON.stringify(doc) } : null;
}

// → [{ key, name, when, file, doc }], the newest first
export async function leftWork() {
  const all = IDBKeyRange.bound("rec:", "rec:\uffff"), keys = await store("readonly", (o) => o.getAllKeys(all)), recs = await store("readonly", (o) => o.getAll(all));
  const alive = new Set(locks ? (await locks.query()).held.map((l) => l.name) : [LOCK + SESSION]);
  const out = keys.map((key, i) => ({ ...recs[i], key })).filter((r) => r.doc && !alive.has(LOCK + r.key.split(":")[1]));
  const old = await oldWork().catch(() => null);
  return [...out.sort((a, b) => b.when - a.when), ...(old ? [old] : [])];
}
export async function dropLeft(key) {
  await store("readwrite", (o) => o.delete(key));
  if (key === OLD) localStorage.removeItem(OLD);
}
