// Parts that an opened assembly names but that did not come along: standard ones can be drawn from their names.
// Never by itself: a window asks after opening, and what is drawn keeps "(tahmini)" in its name.
import { register } from "./engine";
import { commit, getState, log, setState } from "./store";
import { uid } from "./geom";
import { closeParts } from "./parts";
import { guessFeatures, missingParts, seat } from "./guessparts";
import { outOfSpace } from "./spaces";
import { word } from "@/i18n";

export const offers = (doc = getState().doc) => missingParts(closeParts(doc));
// After opening a file: the window only comes where a name says enough
export function offerMissing() {
  const L = offers().filter((q) => q.got); if (!L.length) return;
  setState({ dialog: "guess" });
  log(`Dosyası verilmeyen ${L.length} standart parça adından çizilebilir. Pencereyi yeniden açmak için MISSINGPARTS`, "warn");
}
// L: [{ key, file, k, s, L, axis, mid }], as confirmed
export function drawMissing(list) {
  const by = new Map(list.map((q) => [q.key, q])); if (!by.size) return;
  let n = 0;
  commit((d0) => {
    const d = closeParts(outOfSpace(d0)), parts = { ...d.parts }, made = new Map(), names = new Set(Object.values(parts).map((p) => p.name));
    const partOf = (q) => {
      if (made.has(q.key)) return made.get(q.key);
      const marked = { name: `${q.file} (tahmini)` }, base = word(marked.name); let name = base, i = 2; while (names.has(name)) name = `${base} ${i++}`; names.add(name);
      const id = uid("p"); parts[id] = { name, guess: true, features: guessFeatures(q, uid) }; made.set(q.key, id); return id;
    };
    const fill = (o) => {
      const mine = (o.gaps || []).filter((g) => by.has(`${g.file}|${g.config || ""}`)); if (!mine.length) return o;
      const { gaps, ...rest } = o, left = gaps.filter((g) => !mine.includes(g));
      return { ...rest, ...(left.length ? { gaps: left } : {}), features: [...o.features, ...mine.map((g) => { const q = by.get(`${g.file}|${g.config || ""}`), part = partOf(q); n++; return { id: uid("f"), type: "component", name: parts[part].name, params: { part, m: seat(g.m, q) }, suppressed: !!g.hidden }; })] };
    };
    const top = fill(d); for (const id of Object.keys(d.parts || {})) parts[id] = fill(parts[id]);
    return { ...top, parts };
  });
  setState({ dialog: null, mode: "3d", zoomFit3d: Date.now() });
  log(`${by.size} parça adından çizildi, ${n} yere kondu. Adlarında "tahmini" yazar: yönünü, boyunu ve deliklerini kontrol edin; vazgeçmek için geri alın`, "warn");
}
register("MISSINGPARTS", () => {
  if (!offers().length) return log("Bu belgede dosyası eksik parça yok", "err");
  setState({ dialog: "guess" });
}, { alias: ["EKSIKPARCALAR", "EKSIKPARCA"], mode: "3d" });
