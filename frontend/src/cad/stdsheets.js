// The general sheet templates that come with the program: ANSI A to E, with a title block for company, logo and values.
// They have the form of the person's own templates (sheettpl.js), so that a sheet treats both alike.
const SIZES = [["A", 279.4, 215.9, 2, 2], ["B", 431.8, 279.4, 4, 2], ["C", 558.8, 431.8, 4, 4], ["D", 863.6, 558.8, 8, 4], ["E", 1117.6, 863.6, 8, 8]];
// The general tolerances as they start; the person changes them in the sheet's values: key, name, start value
export const TOLERANCES = [["f_tolaci", "Açısal tolerans", "±0,5°"], ["f_tol2", "Tolerans, iki ondalık", "±0,1"], ["f_tol3", "Tolerans, üç ondalık", "±0,05"]];
const M = 12.7, W0 = 150, H0 = 50, r2 = (v) => Math.round(v * 100) / 100;

function make([format, W, H, across, up]) {
  const lines = [], texts = [], slots = [], x0 = r2(W - M - W0), y0 = r2(H - M - H0);
  const line = (w, ...p) => lines.push([w, 0, ...p.map(r2)]), word = (s, x, y, h = 1.8, w) => texts.push({ x: r2(x), y: r2(y), h, s, ...(w ? { w } : {}) });
  line(0.25, M / 2, M / 2, W - M / 2, M / 2, W - M / 2, H - M / 2, M / 2, H - M / 2, M / 2, M / 2);
  line(0.7, M, M, W - M, M, W - M, H - M, M, H - M, M, M);
  // zones: numbers from the right, letters from below
  for (let i = 0; i < across; i++) {
    const w = W / across, x = W - (i + 0.5) * w - 1;
    for (const y of [M - 1.7, H - M / 2 - 1.7]) word(`${i + 1}`, x, y, 3);
    if (i) for (const [a, b] of [[M / 2, M], [H - M, H - M / 2]]) line(0.35, i * w, a, i * w, b);
  }
  for (let i = 0; i < up; i++) {
    const h = H / up, y = H - (i + 0.5) * h + 1.5;
    for (const x of [M / 2 + 2, W - M + 2]) word("ABCDEFGH"[i], x, y, 3);
    if (i) for (const [a, b] of [[M / 2, M], [W - M, W - M / 2]]) line(0.35, a, i * h, b, i * h);
  }
  const at = (w, ...p) => line(w, ...p.map((v, i) => v + (i % 2 ? y0 : x0))), say = (s, x, y, h, w) => word(s, x0 + x, y0 + y, h, w);
  const slot = (s, x, y, h, w, a = 0, more) => slots.push({ x: r2(x0 + x), y: r2(y0 + y), h, step: r2(h * 1.4), at: a, w, s, ...more });
  // frame of the block, its three columns and their rows
  at(0.7, 0, H0, 0, 0, W0, 0); at(0.35, 36, 0, 36, H0); at(0.35, 80, 0, 80, H0);
  for (const y of [6, 29, 44]) at(0.25, 0, y, 36, y);
  for (const y of [5, 10, 15, 20, 35, 44]) at(0.25, 36, y, 80, y);
  for (const y of [20, 35, 44]) at(0.25, 80, y, W0, y);
  at(0.25, 50, 0, 50, 20); at(0.25, 66, 0, 66, 20); at(0.25, 68, 35, 68, 44); at(0.25, 92, 35, 92, 44); at(0.25, 112, 44, 112, H0);
  say("AKSİ BELİRTİLMEDİĞİ SÜRECE", 1, 4, 1.8, 34); say("BOYUTLAR MİLİMETREDİR", 1, 9, 1.6, 34); say("TOLERANSLAR", 1, 12, 1.6, 34);
  for (const [s, v, y] of [["AÇISAL", "f_tolaci", 15], ["İKİ ONDALIK BASAMAK", "f_tol2", 18], ["ÜÇ ONDALIK BASAMAK", "f_tol3", 21]]) { say(s, 1, y, 1.6, 24); slot(`{${v}}`, 27, y, 1.6, 8.5); }
  say("GEOMETRİK TOLERANSLARI", 1, 25, 1.6, 34); say("ISO 1101:2017'YE GÖRE YORUMLA", 1, 27.9, 1.6, 34);
  say("TEKNİK RESMİ ÖLÇEKLEMEYİN", 1, 48, 1.8, 34);
  say("İSİM", 51, 3.5, 1.8, 14); say("TARİH", 67, 3.5, 1.8, 12);
  for (const [s, who, day, y] of [["TASARIM", "creator", "date", 8.5], ["ONAY", "approver", "f_onaytarihi", 13.5], ["KONTROL", "f_kontrol", "f_kontroltarihi", 18.5]]) { say(s, 37, y, 1.8, 12); slot(`{${who}}`, 51, y, 1.8, 14.5); slot(`{${day}}`, 67, y, 1.8, 12.5); }
  say("ÖZEL İŞLEMLER", 37, 23, 1.8, 42); slot("{f_ozelislem}", 37, 28, 2.2, 42);
  say("MALZEME", 37, 38, 1.8, 30); slot("{material}", 37, 42.5, 2.5, 30);
  say("KÂĞIT", 69, 38, 1.8, 10); slot("{format}", 74, 42.8, 3, 10, 1);
  say("AĞIRLIK", 37, 48, 1.8, 12); slot("{mass}", 51, 48.2, 2.5, 28);
  say("TANIM", 81, 23, 1.8, 20); slot("{title}", 115, 31, 3.5, 67, 1);
  say("REV", 81, 38, 1.8, 10); slot("{rev}", 86, 42.8, 3, 10, 1);
  say("PARÇA NO", 93, 38, 1.8, 30); slot("{number}", 121, 42.8, 3.5, 56, 1);
  say("ÖLÇEK", 81, 48, 1.8, 10); slot("{scale}", 93, 48.2, 2.5, 18);
  say("SAYFA", 113, 48, 1.8, 10); slot(["{page}", "{pages}"].join(" / "), 126, 48.2, 2.5, 23);
  // the company stands below its logo, or alone in the middle
  slot("{owner}", 115, 12, 4.5, 67, 1, { logo: 0 }); slot("{owner}", 115, 18.6, 2.2, 67, 1, { logo: 1 });
  return { id: `std-${format}`, std: 1, name: `ANSI ${format}`, W, H, frame: { x: M, y: M, w: r2(W - 2 * M), h: r2(H - 2 * M) }, tb: { x: x0, y: y0, w: W0, h: H0 }, lines, rings: [], fills: [], texts, slots,
    logo: { x: r2(x0 + 82), y: r2(y0 + 1), w: 66, h: 14.5 }, sign: { x: r2(x0 + 9), y: r2(y0 + 36.5), d: 9 },
    fields: [["f_onaytarihi", "Onay tarihi"], ["f_kontrol", "Kontrol eden"], ["f_kontroltarihi", "Kontrol tarihi"], ["f_ozelislem", "Özel İşlem"], ...TOLERANCES.map(([k, l]) => [k, l])], start: Object.fromEntries(TOLERANCES.map(([k, , v]) => [k, v])) };
}
export const STANDARD_SHEETS = SIZES.map(make);
