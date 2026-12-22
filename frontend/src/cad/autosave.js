// The open drawing is kept in the browser between visits: small ones in localStorage, large ones (over its 5 MB) in IndexedDB.
const KEY = "opencad.autosave.v1", BIG = "indexeddb";

export function store(mode, fn) {
  return new Promise((res, rej) => {
    const o = indexedDB.open("opencad", 1);
    o.onupgradeneeded = () => o.result.createObjectStore("autosave");
    o.onerror = () => rej(o.error);
    o.onsuccess = () => {
      const t = o.result.transaction("autosave", mode), r = fn(t.objectStore("autosave"));
      t.oncomplete = () => { o.result.close(); res(r.result); };
      t.onerror = () => rej(t.error);
    };
  });
}

export async function loadAutosave() {
  const s = localStorage.getItem(KEY);
  return JSON.parse((s === BIG ? await store("readonly", (o) => o.get(KEY)) : s) || "null");
}

export async function storeAutosave(doc) {
  const s = JSON.stringify(doc);
  if (s.length < 2e6) try { return localStorage.setItem(KEY, s); } catch (e) { /* full: use the database */ }
  try { await store("readwrite", (o) => o.put(s, KEY)); localStorage.setItem(KEY, BIG); } catch (e) { console.warn("Otomatik kayıt yapılamadı", e); }
}
