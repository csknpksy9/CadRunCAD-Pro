// Arithmetic for CAL and for "=..." answers: + - * / ^ ( ), sin cos tan asin acos atan (degrees), sqrt abs ln log round, pi.
const FN = { sin: (x) => Math.sin((x * Math.PI) / 180), cos: (x) => Math.cos((x * Math.PI) / 180), tan: (x) => Math.tan((x * Math.PI) / 180), asin: (x) => (Math.asin(x) * 180) / Math.PI, acos: (x) => (Math.acos(x) * 180) / Math.PI, atan: (x) => (Math.atan(x) * 180) / Math.PI, sqrt: Math.sqrt, abs: Math.abs, ln: Math.log, log: Math.log10, round: Math.round };
// names: a function giving the value of a name, for formulas of dimensions
export function calc(src, names) {
  const T = String(src).toLowerCase().match(/\d+(?:[.,]\d+)?(?:e[-+]?\d+)?|[a-zçğıöşü_][a-z0-9çğıöşü_]*|[-+*/^()]|\S/g) || [];
  let i = 0;
  const fail = () => { throw new Error("calc"); };
  const atom = () => {
    const t = T[i++];
    if (t === "(") { const v = sum(); if (T[i++] !== ")") fail(); return v; }
    if (t === "pi") return Math.PI;
    if (FN[t]) { if (T[i] !== "(") fail(); return FN[t](atom()); }
    if (names && t && /^[a-zçğıöşü_]/.test(t)) { const v = names(t); if (v == null) fail(); return v; }
    if (t == null || !/^\d/.test(t)) fail();
    return +t.replace(",", ".");
  };
  const pow = () => { const b = atom(); if (T[i] === "^") { i++; return b ** unary(); } return b; };
  const unary = () => { if (T[i] === "-") { i++; return -unary(); } if (T[i] === "+") i++; return pow(); };
  const prod = () => { let v = unary(); while (T[i] === "*" || T[i] === "/") v = T[i++] === "*" ? v * unary() : v / unary(); return v; };
  const sum = () => { let v = prod(); while (T[i] === "+" || T[i] === "-") v = T[i++] === "+" ? v + prod() : v - prod(); return v; };
  try { const v = sum(); return i === T.length && isFinite(v) ? v : null; } catch (e) { return null; }
}
