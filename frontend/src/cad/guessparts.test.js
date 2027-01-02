import { AXES, guessFeatures, missingParts, readName, seat } from "./guessparts";

const T = (n) => { const r = readName(n); return r && [r.k, r.s, r.L].join(" "); };
test("what a file name says about a standard part", () => {
  for (const [n, want] of [
    ["ISO 10799-2 - 80x40x3 - 415", "RHS 80x40x3 415"], ["EN 10219 50x50x3 L=720", "SHS 50x50x3 720"], ["Kutu Profil 30x2 - 250", "SHS 30x2"], ["70x50x3 - 612,5", "RHS 70x50x3 612.5"],
    ["DIN 1028 L 50x50x5-345", "L 50x50x5 345"], ["Köşebent 40x40x4x900", "L 40x40x4 900"], ["48.3x3.2 - 512.5", "CHS 48.3x3.2 512.5"], ["Boru Ø60,3x4", "CHS 60.3x4 "], ["ISO 657-14 - 42.4 x 2.6 - 88", "CHS 42.4x2.6 88"],
    ["ISO 1035-1 - 16 - 210", "RD 16 210"], ["ISO 1035_1 - 32 - 415.5", "RD 32 415.5"], ["DIN 1013_2 - 18 - 95_Tambur", "RD 18 95"], ["Mil Ø35x420", "RD 35 420"], ["round bar 12 x 75", "RD 12 75"], ["Lama 50x8 - 300", "FLAT 50x8 300"], ["IPE_160 - 2400", "IPE 160 2400"], ["HEA 200", "HEA 200 "],
    ["SKF 7306 BEP", "BRG 7306 "], ["6205-2RS", "BRG 6205 "], ["Rulman 6010", "BRG 6010 "], ["DIN 625 - 6004", "BRG 6004 "],
  ]) { const got = T(n); if (want === "SHS 30x2") expect(got).toMatch(/^SHS 30x(30x)?2 250$/); else expect([n, got]).toEqual([n, want]); }
  // what does not say enough is left alone
  for (const n of ["Plaka 200x150x10", "Gövde", "M8x30", "ISO 4762 M10 x 40", "Kapak 6205", "Flanş 120", "60x40", "Parça 300x200x8", "L kol", "Shaft", "DIN 912 - M6x20", "ISO 15", "Dişli 20x3"]) expect([n, T(n)]).toEqual([n, null]);
});
test("the missing parts are gathered from the whole assembly, and a part is put along the axis that was chosen", () => {
  const I = [1, 0, 0, 5, 0, 1, 0, 6, 0, 0, 1, 7], g = (file, config) => ({ file, config, m: I });
  const L = missingParts({ gaps: [g("Lama 40x5", "L=200"), g("Kol")], parts: { a: { gaps: [g("Kol"), g("Lama 40x5", "L=300")] }, b: {} } });
  expect(L.map((q) => [q.file, q.n, q.got?.L])).toEqual([["Lama 40x5", 1, 200], ["Kol", 2, undefined], ["Lama 40x5", 1, 300]]);
  const q = { k: "RHS", s: "90x50x4", L: 1000 }, end = (m) => [m[0] * 1000 + m[3], m[4] * 1000 + m[7], m[8] * 1000 + m[11]];
  expect(end(seat(I, { ...q, axis: "z" }))).toEqual([5, 6, 1007]); expect(end(seat(I, { ...q, axis: "y" }))).toEqual([5, 1006, 7]); expect(end(seat(I, { ...q, axis: "x", mid: true }))).toEqual([505, 6, 7]);
  for (const m of Object.values(AXES)) expect(m[0] * (m[5] * m[10] - m[6] * m[9]) - m[1] * (m[4] * m[10] - m[6] * m[8]) + m[2] * (m[4] * m[9] - m[5] * m[8])).toBe(1);
  let i = 0; const F = guessFeatures(q, () => `f${i++}`); expect(F.map((f) => f.type)).toEqual(["sketch", "extrude"]); expect(F[1].params.sketch).toBe(F[0].id);
  const A = guessFeatures({ k: "L", s: "50x50x5", L: 10 }, () => `g${i++}`)[0].params.ents.filter((e) => e.type === "line").flatMap((e) => [e.p1, e.p2]); expect(Math.min(...A.map((p) => p[0]))).toBeCloseTo(0);
  expect(guessFeatures({ k: "BRG", s: "7204" }, () => `h${i++}`).map((f) => f.type)).toContain("circular");
});
