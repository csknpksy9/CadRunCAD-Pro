// The pictures of drawings and title blocks, by their data
const pictures = new Map();
let again = () => {};
export const whenLoaded = (f) => { again = f; };
export function load(src) {
  let i = pictures.get(src);
  if (!i) { i = new Image(); i.onload = () => again(); i.src = src; pictures.set(src, i); }
  return i;
}
// The picture once it can be drawn; until then null, and the drawing is painted again when it is there
export const pictureOf = (src) => { const i = load(src); return i.complete && i.naturalWidth ? i : null; };
// Pictures that were not on the screen yet are loaded before printing
export const loaded = (list) => Promise.all([...new Set(list.filter(Boolean))].map((src) => { const i = load(src); return i.complete ? null : i.decode().catch(() => {}); }));
