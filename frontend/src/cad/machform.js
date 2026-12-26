import { PI, rad } from "./machfields";

const inv = (a) => Math.tan(a) - a;
// Form and stress factor for a load at the tip (DIN 3990 / ISO 6336-3), basic rack 1.25 · 0.38
export function toothForm(zn, x, an = rad(20), hf = 1.25, rho = 0.38) {
  const E = PI / 4 - hf * Math.tan(an) - ((1 - Math.sin(an)) * rho) / Math.cos(an), G = rho - hf + x, H = (2 / zn) * (PI / 2 - E) - PI / 3;
  let th = PI / 6; for (let i = 0; i < 60; i++) th = ((2 * G) / zn) * Math.tan(th) - H;
  const s = zn * Math.sin(PI / 3 - th) + Math.sqrt(3) * (G / Math.cos(th) - rho), r = rho + (2 * G * G) / (Math.cos(th) * (zn * Math.cos(th) ** 2 - 2 * G));
  const da = zn + 2 * (1 + x), aa = Math.acos((zn * Math.cos(an)) / da), g = (PI / 2 + 2 * x * Math.tan(an)) / zn + inv(an) - inv(aa), aF = aa - g;
  const h = ((Math.cos(g) - Math.sin(g) * Math.tan(aF)) * da - zn * Math.cos(PI / 3 - th) - G / Math.cos(th) + rho) / 2;
  const L = s / h, q = s / (2 * r);
  return { YF: (6 * h * Math.cos(aF)) / (s * s * Math.cos(an)), YS: (1.2 + 0.13 * L) * q ** (1 / (1.21 + 2.3 / L)) };
}
