// The cam station of a progressive die that bends (dieprog.js): it turns the ends of legs, which hang down already, in under the base.
// From its station on the island of the die is a T: the strip rides on the head, the stem leaves room for the ends below it. A slide in
// the die goes in under the head, pushed by a wedge in the upper half; springs push it back until it meets the block behind the wedge.
// u is measured from the face of the island outwards, z from the upper side of the lower shoe.
import { need, upTo } from "./machfields";
import { SPRINGS, mouthOf, wallGap, zone } from "./diebend";

const PI = Math.PI;
const WEAR = 5; // the hardened plate that the slide runs on
const RAIL = { w: 8, h: 8, over: 10 }; // the foot of the slide on both sides, and how much of the guide lies over it
const AIR = 2; // between the leg that hangs down and the slide that is back
const BESIDE = 16; // the block that holds the leg against the head from outside

// What follows from the part alone: how deep the head is, how long the end, how far the slide goes
export function camsOf({ lips, bends, S, tol, tall }) {
  return lips.map((f) => {
    const b = bends.find((q) => q.s === f.s);
    const Y = [b, f].map((q) => q.s * q.y);
    const half = (q) => zone(PI / 2, q.r, S) / 2;
    const flat = Y[1] - half(f) - (Y[0] + half(b));
    const deep = b.r + flat + f.r;
    const end = tall / 2 - Y[1] - half(f);
    need(flat >= 1.5, "İçe dönen ucun bükümü kolun bükümüne çok yakın; aradaki düz boyu büyütün");
    const lip = f.r + end; // from the face of the head inwards
    const rm = mouthOf(S);
    const gap = +wallGap(S, lip + S, tol).toFixed(3);
    const dive = Math.ceil((rm + f.r + 2 * S + 2) * 2) / 2;
    const way = dive + S + AIR;
    const wedge = way + 6;
    const high = Math.ceil(Math.max(20, wedge + 6));
    const spring = springFor(way);
    return {
      ...f,
      deep,
      lip,
      outer: lip + S,
      rm,
      gap,
      dive,
      way: +way.toFixed(2),
      wedge: +wedge.toFixed(2),
      high,
      spring,
      stem: Math.ceil(Math.max(lip, dive) + 2),
      room: deep + gap + high + WEAR, // the die is at least as thick
    };
  });
}
function springFor(way) {
  for (const [D, rod, L] of SPRINGS.slice(0, 2)) {
    const q = L.find(([L0]) => (way + 2) / L0 <= 0.4);
    if (q)
      return { D, rod, L0: q[0], rate: q[1], len: +(q[0] - way - 2).toFixed(2), F0: 2 * q[1], F: (way + 2) * q[1] };
  }
  return need(
    false,
    "Kam kızağını geri iten yayın yolu yetmiyor; sac ya da büküm yarıçapı bu kalıp tipi için çok büyük",
  );
}
// How much of the strip's length the station needs on each side of its middle
export const halfOf = (w, ds) => w / 2 + 1 + RAIL.w + bodyOf(ds);
const bodyOf = (ds) => Math.ceil(2.4 * ds);

// The sizes in the die. legs: of the bends next to the base
export function camDie({ cams, legs, st, step, h, ds, gapW, Rm, S, island, tb }) {
  const width = island - cams.reduce((s, q) => s + q.stem, 0);
  const most = (island - 6) / cams.length - 2;
  need(
    width >= 6,
    `İçe dönen uçlar arasında kalıbın gövdesine en az 6 mm yer kalmalı; bu tabanda uçlar dıştan en çok ${Math.max(0, Math.floor((most + S) * 10) / 10)} mm olabilir`.replace(
      ".",
      ",",
    ),
  );
  return cams.map((q) => {
    const leg = legs.find((f) => f.s === q.s);
    const back = Math.ceil(gapW + BESIDE + 6 + q.wedge); // the rear of the slide when it is in
    const L = q.L;
    const P = 0.22 * S * L * Rm;
    const x = (leg.x0 + leg.x1) / 2 + st * step;
    const half = (leg.x1 - leg.x0) / 2 + 1;
    const low = h - q.deep - q.gap; // the top of the slide
    return {
      ...q,
      st,
      face: leg.face,
      x,
      half,
      body: bodyOf(ds),
      wear: WEAR,
      rail: RAIL,
      back,
      thick: q.way, // of the wedge behind the slide: the slide comes to rest against the block when it is back
      top: low,
      bottom: WEAR,
      high: +(low - WEAR).toFixed(3),
      in: gapW,
      beside: BESIDE,
      hold: +(q.deep - q.r - 1).toFixed(2), // how far the block beside the leg reaches below the strip
      P,
      down: 1.25 * P + q.spring.F * (half > 24 ? 2 : 1),
      springs: half > 24 ? 2 : 1,
      out: back + q.way + tb,
      bend: (6 * P * q.stem) / (2 * half * q.deep ** 2), // of the head over the slide
      heelH: upTo(low + 8, [30, 35, 40, 45, 50, 60, 70, 80, 100]),
      width,
    };
  });
}
