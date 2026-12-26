// What the machine element calculations share: number texts, checks of the input and fields that several of them ask for.
export const PI = Math.PI, rad = (a) => (a * PI) / 180, deg = (a) => (a * 180) / PI, sq = (x) => x * x;
export const say = (v, n = 4) => { if (typeof v === "string") return v; if (!Number.isFinite(v)) return v > 0 ? "∞" : "-"; const s = Math.abs(v) >= 10 ** n ? String(Math.round(v)) : String(+v.toPrecision(n)); return s.replace(".", ","); };
export const need = (ok, text) => { if (!ok) throw new Error(text); };
export const line = (a, b, n, f) => Array.from({ length: n + 1 }, (_, i) => { const x = a + ((b - a) * i) / n; return [x, f(x)]; });
export const torqueOf = (v) => (v.by === "T" ? v.T : (9549.3 * v.P) / v.n);
export const upTo = (x, L) => L.find((q) => q >= x - 1e-9) ?? L[L.length - 1];
export const roundUp = (x, step) => Math.ceil(x / step - 1e-9) * step;

export const num = (k, l, u, d, more) => ({ k, l, u, d, t: "num", ...more });
export const sel = (k, l, d, o, more) => ({ k, l, d, o, t: "sel", ...more });
export const same = (L) => L.map((x) => [String(x), String(x)]);
export const POWER = [sel("by", "Yük", "P", [["P", "Güç ve devir"], ["T", "Tork"]]), num("P", "Güç", "kW", 5, { when: (v) => v.by !== "T" }), num("n", "Devir", "dev/dk", 1450, { when: (v) => v.by !== "T" }), num("T", "Tork", "N·m", 100, { when: (v) => v.by === "T" })];
export const MAT = (d = "C45 çelik") => [{ k: "mat", l: "Malzeme", t: "mat", d }, num("Re", "Akma dayanımı", "MPa", 340, { when: (v) => !v.mat }), num("Rm", "Çekme dayanımı", "MPa", 620, { when: (v) => !v.mat }), num("E", "Elastisite modülü", "MPa", 210000, { when: (v) => !v.mat })];
export const S = (d = 1.5) => num("S", "İstenen emniyet", "", d);
// Power and speed that both stay in the form, because the speed is also needed for other results
export const DRIVE = (P, n, KA = 1.5) => [num("P", "Güç", "kW", P), num("n", "Devir", "dev/dk", n), num("KA", "İşletme katsayısı", "", KA)];
export const driven = (v) => (9549.3 * v.P * v.KA) / v.n;
