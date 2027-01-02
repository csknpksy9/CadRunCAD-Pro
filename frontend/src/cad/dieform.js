// Embossings and ribs on a progressive die that bends (dieprog.js): pressed into the flat base after the holes, before the notches.
// A shape that goes down is made by a punch of the upper half in a hollow of the die; one that goes up by an insert of the die that
// stands proud, the stripper presses the strip over it. Pins lift the strip over both before the next feed.
// A shape: { base: outline of the punch, mouth: outline where the outer side leaves the flat sheet, h, r, lean (degrees), dn }
import { need } from "./machfields";
import { zone } from "./diebend";
import { along, boxOfPts, gap, points, toEdge } from "./dieshape";

const f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
const AROUND = 0.5; // room around a shape that is made already

// How far the sheet stretches over the shape across its narrow side, from one edge in the flat sheet to the other, along its middle line
export function strainOf({ base, mouth, h, r, lean }, S) {
  const b = boxOfPts(points(base, 5));
  const m = boxOfPts(points(mouth, 5));
  const wide = Math.min(b[2] - b[0], b[3] - b[1]);
  const all = Math.min(m[2] - m[0], m[3] - m[1]);
  const a = (lean * Math.PI) / 180;
  const turn = Math.PI / 2 - a;
  const saved = (r + S / 2) * (2 * Math.tan(turn / 2) - turn); // by each rounded corner
  const top = Math.max(0, wide - 2 * h * Math.tan(a));
  const path = all - wide + top + (2 * h) / Math.cos(a) - 4 * saved;
  return Math.max(0, path / all - 1);
}
// Common values of the breaking strain, from the tensile strength
const breaks = (Rm, E) => (E < 150000 ? 0.18 : Rm <= 400 ? 0.28 : Rm <= 500 ? 0.22 : Rm <= 650 ? 0.17 : 0.12);

// Those that this die makes, and what is said of the others
export function shapesOf({ part, stamps, S, Rm, E, up, dn, tall, cam, outer, holes, warn }) {
  if (part.strange)
    warn.push(
      `Parçada ${part.strange} yerde panjur, köprü, boyunlu delik ya da biçimi çözülemeyen kabartma var; bu kalıp onları yapmaz`,
    );
  if (!stamps.length) return [];
  if (cam) {
    warn.push(
      "Uçları içe dönen parçada bant kaldırılamaz; kabartmalar bu kalıpta yapılmaz, önceden ayrı kalıpta basılmalı",
    );
    return [];
  }
  const y1 = up ? up.y - zone(Math.PI / 2, up.r, S) / 2 : tall / 2;
  const y0 = dn ? dn.y + zone(Math.PI / 2, dn.r, S) / 2 : -tall / 2;
  const own = stamps.filter((q) => {
    const b = boxOfPts(points(q.mouth, 5));
    return b[1] > y0 && b[3] < y1;
  });
  if (own.length < stamps.length)
    warn.push(`${stamps.length - own.length} kabartma bükülen kolda; bu kalıp yalnız tabandaki kabartmaları yapar`);
  const most = 0.75 * breaks(Rm, E);
  const near = holes.map((L) => points(L, 6));
  const rim = points(outer, 3);
  return own.map((q) => {
    const P = points(q.mouth, 6);
    const far = Math.min(...P.map((p) => toEdge(p, rim)), ...near.map((Q) => gap(P, Q)));
    need(far >= S + 1, "Kabartma parçanın kenarına ya da deliğe çok yakın; zımbalar arasında kalıba et kalmaz");
    if (far < 3 * S)
      warn.push(
        `Kabartma kenara ya da deliğe ${f2(far)} mm uzakta; sac içeri çekilir, kenar bozulabilir (en az ${f2(3 * S)} mm önerilir)`,
      );
    // Source: 4ming.de, forming handbook, force for embossing: length x thickness x strength x cos of the wall's lean
    const a = (q.lean * Math.PI) / 180;
    return { ...q, P, far, F: along(q.base).L * S * Rm * Math.cos(a), strain: strainOf(q, S), most };
  });
}
// What the plates need for them
export const heightOf = (shapes, dn) => Math.max(0, ...shapes.filter((q) => q.dn === dn).map((q) => q.h));
export { AROUND };
