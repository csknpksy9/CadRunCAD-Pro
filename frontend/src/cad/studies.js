// Studies of the model: what they hold and what is sent to the solver. Pure functions; the commands are in commandsSim.js.
// doc.studies = [{ id, name, type, part?, off: [bodies left out], fixtures: [], loads: [], pairs: [], contact, mesh: { level | size, refine, curved }, mu, opts }]
import { evalFormula, namesOf } from "./solid";
import { material } from "./materials";

export const TYPES = {
  static: { label: "Statik dayanım", icon: "Weight", text: "Gerilme, yer değiştirme, emniyet katsayısı. Montajda parçalar arası temas" },
  modal: { label: "Doğal frekans", icon: "AudioWaveform", text: "Parçanın kendiliğinden titreştiği frekanslar ve biçimler" },
  buckling: { label: "Burkulma", icon: "Spline", text: "İnce ve uzun parçaların basınç altında yana kaçma yükü" },
  thermal: { label: "Isı", icon: "Thermometer", text: "Sıcaklık dağılımı ve ısı akısı, sürekli ya da zamana göre" },
  fatigue: { label: "Yorulma", icon: "RefreshCcw", text: "Tekrarlanan yükte ömür, hasar ve yorulma emniyeti" },
  drop: { label: "Düşürme ve çarpma", icon: "ArrowDownToLine", text: "Sert zemine çarpan parçadaki en yüksek gerilme, çarpma kuvveti, kalıcı ezilme" },
  harmonic: { label: "Titreşen yük", icon: "Activity", text: "Belli frekans aralığında titreşen yüke verilen en büyük yanıt" },
};
const FACE = { k: "refs", l: "Yüzler", t: "refs", acc: ["face"] };
const PLACE = { ...FACE, l: "Yüz veya kenarlar", acc: ["face", "edge"] };
const DIR = { k: "dir", l: "Yön", t: "dir" };
const FLIP = { k: "flip", l: "Ters yön", t: "bool", d: 0 };
const V = (l, d) => ({ k: "v", l, t: "num", d });
export const FIXES = {
  fixed: { label: "Ankastre", icon: "Anchor", cmd: "SIMFIXED", params: [PLACE] },
  slider: { label: "Kızak", icon: "MoveHorizontal", cmd: "SIMSLIDER", params: [FACE], tip: "Yüz kendi düzleminde kayar, ona dik yönde kıpırdamaz. Simetri için de kullanılır" },
  hinge: { label: "Menteşe", icon: "CircleDot", cmd: "SIMHINGE", params: [{ ...FACE, l: "Silindirik yüzler" }, { k: "slide", l: "Eksen boyunca kayabilir", t: "bool", d: 0 }] },
  disp: { label: "Verilen yer değiştirme", icon: "MoveDiagonal", cmd: "SIMDISP", params: [PLACE, { k: "x", l: "X (mm, boş: serbest)", t: "opt" }, { k: "y", l: "Y (mm, boş: serbest)", t: "opt" }, { k: "z", l: "Z (mm, boş: serbest)", t: "opt" }] },
  spring: { label: "Yaylı mesnet", icon: "Tally4", cmd: "SIMSPRING", params: [FACE, { k: "kn", l: "Dik rijitlik (N/mm)", t: "num", d: 1000 }, { k: "kt", l: "Yüzey boyunca (N/mm)", t: "num", d: 0 }] },
};
const heat = true;
export const LOADS = {
  force: { label: "Kuvvet", icon: "ArrowDown", cmd: "SIMFORCE", params: [PLACE, V("Kuvvet (N, toplam)", 1000), { k: "how", l: "Yönü", t: "sel", d: "normal", o: [["normal", "Yüze dik, içeri"], ["dir", "Seçilen yönde"]] }, { ...DIR, when: (p) => p.how === "dir" }, { ...FLIP, when: (p) => p.how === "dir" }] },
  pressure: { label: "Basınç", icon: "ArrowDownToLine", cmd: "SIMPRESSURE", params: [FACE, V("Basınç (MPa)", 1)] },
  torque: { label: "Tork", icon: "RotateCw", cmd: "SIMTORQUE", params: [FACE, V("Tork (N·mm)", 10000), { ...DIR, k: "axis", l: "Eksen", none: "Yüzün kendi ekseni" }, FLIP] },
  remote: { label: "Uzak yük", icon: "Crosshair", cmd: "SIMREMOTE", params: [FACE, ...["x", "y", "z"].map((k) => ({ k: `f${k}`, l: `F${k} (N)`, t: "num", d: 0 })), ...["x", "y", "z"].map((k) => ({ k: `m${k}`, l: `M${k} (N·mm)`, t: "num", d: 0 })), ...["x", "y", "z"].map((k) => ({ k: `p${k}`, l: `Uygulama noktası ${k.toUpperCase()}`, t: "num", d: 0 }))] },
  bearing: { label: "Yatak yükü", icon: "CircleArrowDown", cmd: "SIMBEARING", params: [{ ...FACE, l: "Silindirik yüzler" }, V("Kuvvet (N)", 1000), DIR, FLIP] },
  gravity: { label: "Yer çekimi", icon: "ArrowBigDownDash", cmd: "SIMGRAVITY", params: [V("İvme (m/s²)", 9.81), DIR, FLIP] },
  spin: { label: "Merkezkaç", icon: "Fan", cmd: "SIMSPIN", params: [V("Devir (dev/dk)", 1000), { ...DIR, k: "axis", l: "Dönme ekseni" }] },
  temp: { label: "Sıcaklık değişimi", icon: "ThermometerSun", cmd: "SIMTEMP", params: [V("Parçaların sıcaklığı (°C)", 80)] },
  mass: { label: "Dağıtılmış kütle", icon: "Weight", cmd: "SIMMASS", params: [FACE, V("Kütle (kg)", 1)] },
  tfix: { label: "Sabit sıcaklık", icon: "Thermometer", cmd: "SIMTFIX", heat, params: [FACE, V("Sıcaklık (°C)", 100)] },
  conv: { label: "Taşınım", icon: "Wind", cmd: "SIMCONV", heat, params: [FACE, { k: "h", l: "Katsayı (W/m²K)", t: "num", d: 10 }, V("Ortam sıcaklığı (°C)", 20)] },
  glow: { label: "Işınım", icon: "Sun", cmd: "SIMGLOW", heat, params: [FACE, { k: "e", l: "Yayma katsayısı (0-1)", t: "num", d: 0.8 }, V("Çevre sıcaklığı (°C)", 20)] },
  flux: { label: "Isı akısı", icon: "Flame", cmd: "SIMFLUX", heat, params: [FACE, V("Isı akısı (W/m²)", 1000)] },
  power: { label: "Isı gücü", icon: "Zap", cmd: "SIMPOWER", heat, params: [{ ...FACE, none: "Bütün hacim" }, V("Güç (W, toplam)", 10)] },
};
export const PAIR = { params: [FACE, { k: "kind", l: "Davranış", t: "sel", d: "contact", o: [["bonded", "Yapışık (kaynaklı gibi)"], ["contact", "Temas (ayrılabilir)"], ["free", "Birbirini görmez"]] }, { k: "mu", l: "Sürtünme katsayısı", t: "num", d: 0, when: (p) => p.kind === "contact" }] };
export const defOf = (list, it) => (list === "fixtures" ? FIXES[it.kind] : list === "loads" ? LOADS[it.kind] : PAIR);

const COUNT = (l, d) => ({ k: "modes", l, t: "num", d });
const HEAT = { k: "heat", l: "Sıcaklıklar", t: "heat" };
const SOFT = { k: "soft", l: "Serbest kalanı yumuşak yayla tut", t: "bool", d: 0 };
const ADAPT = { k: "adapt", l: "Ağı kendiliğinden incelt", t: "sel", d: "0", o: [["0", "Kapalı"], ["1", "1 tur"], ["2", "2 tur"], ["3", "3 tur"]] };
const REST = { k: "t0", l: "Gerilmesiz sıcaklık (°C)", t: "num", d: 20 };
// Thin parts as shells; this goes with none of what the shells can not do
const bends = (p) => !!(p.plastic || p.large), solidOnly = (d) => ({ ...d, when: (p) => !p.shell });
const SHELL = [{ k: "shell", l: "İnce parçayı kabuk olarak çöz", t: "bool", d: 0, when: (p) => !!p.shell || !bends(p) }, { k: "thick", l: "Yüzey gövdelerinin kalınlığı (mm)", t: "num", d: 0, when: (p) => !!p.shell }];
const YIELD = { k: "plastic", l: "Kalıcı şekil değiştirme", t: "bool", d: 0 };
export const OPTS = {
  static: [solidOnly(YIELD), { k: "unload", l: "Yükü sonra kaldır", t: "bool", d: 0, when: (p) => !!p.plastic && !p.shell }, solidOnly({ k: "large", l: "Büyük yer değiştirme", t: "bool", d: 0 }), { k: "steps", l: "Yük adımı (0: kendiliğinden)", t: "num", d: 0, when: (p) => bends(p) && !p.shell }, ...SHELL, { ...ADAPT, when: (p) => !p.shell && !bends(p) }, solidOnly(HEAT), REST, SOFT],
  modal: [COUNT("Biçim sayısı", 6), ...SHELL],
  buckling: [COUNT("Biçim sayısı", 3), ...SHELL, solidOnly(HEAT), REST, SOFT],
  drop: [{ k: "how", l: "Veri", t: "sel", d: "height", o: [["height", "Düşme yüksekliği"], ["speed", "Çarpma hızı"]] }, { k: "height", l: "Yükseklik (mm)", t: "num", d: 1000, when: (p) => p.how !== "speed" }, { k: "speed", l: "Hız (m/s)", t: "num", d: 5, when: (p) => p.how === "speed" }, { k: "way", l: "Hareket yönü", t: "sel", d: "-z", o: ["x", "y", "z"].flatMap((a) => [[`-${a}`, `Ters ${a.toUpperCase()}`], [a, a.toUpperCase()]]) }, YIELD, { k: "time", l: "Süre (ms, 0: kendiliğinden)", t: "num", d: 0 }],
  fatigue: [{ k: "cycles", l: "İstenen ömür (çevrim)", t: "num", d: 1e6 }, { k: "R", l: "Gerilme oranı R (en az/en çok)", t: "num", d: -1 }, { k: "mean", l: "Ortalama gerilme düzeltmesi", t: "sel", d: "goodman", o: [["goodman", "Goodman"], ["gerber", "Gerber"], ["soderberg", "Soderberg"], ["none", "Yok"]] }, { k: "finish", l: "Yüzey katsayısı (0-1)", t: "num", d: 0.8 }, ADAPT, HEAT, REST, SOFT],
  harmonic: [{ k: "f0", l: "Başlangıç (Hz)", t: "num", d: 0 }, { k: "f1", l: "Bitiş (Hz, 0: son biçim)", t: "num", d: 0 }, { k: "damping", l: "Sönüm oranı (%)", t: "num", d: 2 }, COUNT("Kullanılan biçim sayısı", 10)],
  thermal: [{ k: "mode", l: "Hesap", t: "sel", d: "steady", o: [["steady", "Sürekli durum"], ["transient", "Zamana göre"]] }, { k: "time", l: "Süre (s)", t: "num", d: 600, when: (p) => p.mode === "transient" }, { k: "steps", l: "Adım sayısı", t: "num", d: 40, when: (p) => p.mode === "transient" }, { k: "t0", l: "Başlangıç sıcaklığı (°C)", t: "num", d: 20 }],
};
export const LEVELS = [["coarse", "Kaba (hızlı)"], ["medium", "Orta"], ["fine", "İnce (yavaş)"], ["size", "Boy ver…"]];

export const studiesOf = (doc) => (doc.studies || []).filter((s) => (s.part || null) === (doc.part || null));
export const loadFits = (type, kind) => type !== "drop" && (type === "thermal") === !!LOADS[kind].heat;
export const heldBy = (type) => type !== "thermal" && type !== "drop"; // supports count
export const patchStudy = (doc, id, f) => ({ ...doc, studies: doc.studies.map((s) => (s.id === id ? f(s) : s)) });
export const patchItem = (doc, id, list, item, p) => patchStudy(doc, id, (s) => ({ ...s, [list]: s[list].map((q) => (q.id === item ? { ...q, ...p } : q)) }));
export function freshStudy(doc, type, id, name) {
  const have = new Set((doc.studies || []).map((s) => s.name)), base = name || TYPES[type].label;
  let n = base;
  for (let k = 2; have.has(n); k++) n = `${base} ${k}`;
  return { id, name: n, type, ...(doc.part ? { part: doc.part } : {}), off: [], fixtures: [], loads: [], pairs: [], contact: "bonded", mesh: { level: "medium", refine: [], curved: 1 }, opts: {} };
}
export function itemName(s, list, label) {
  const have = new Set(s[list].map((q) => q.name));
  let k = 1;
  while (have.has(`${label} ${k}`)) k++;
  return `${label} ${k}`;
}

// Bodies that take part, each with the name of its material (or "")
export const canEnter = (s, b) => b.solid || (!!s?.opts.shell && b.faces?.length > 0); // surfaces only as shells
export const bodiesIn = (doc, bodies, s) => bodies.filter((b) => canEnter(s, b) && !s.off?.includes(b.id)).map((b) => ({ b, mat: doc.mats?.[b.src || b.id] || "" }));

// What a result depends on: while these stay the same objects, it is up to date
export const stampOf = (doc, s) => { const h = s.opts.heat && doc.studies.find((q) => q.id === s.opts.heat); return [doc.features, doc.params, doc.parts, doc.rollback, doc.mats, doc.matprops, s.type, s.off, s.fixtures, s.loads, s.pairs, s.contact, s.mu, s.mesh, s.opts, h?.loads, h?.opts]; };
export const sameStamp = (a, b) => !!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]);

// → { study } for the server or { error }
export function toSolver(doc, bodies, s, only) {
  const names = namesOf(doc), bad = [], here = bodiesIn(doc, bodies, s);
  const val = (v, what) => { const x = evalFormula(v, names); if (x == null || x === "" || !Number.isFinite(+x)) { bad.push(`${what}: değer hesaplanamıyor`); return 0; } return +x; };
  if (!here.length) return { error: "Analize girecek katı gövde yok" };
  const none = here.filter((q) => !q.mat);
  if (none.length && only !== "mesh") return { error: `Malzemesi seçilmemiş gövde var: ${none.slice(0, 4).map((q) => q.b.name).join(", ")}${none.length > 4 ? "…" : ""}. Analiz panelindeki Malzemeler bölümünden verin` };
  const items = (list) => s[list].filter((q) => !q.skip).map((q) => {
    const out = { id: q.id, name: q.name, kind: q.kind };
    for (const d of defOf(list, q).params) {
      if (d.when && !d.when({ ...defaults(defOf(list, q)), ...q })) continue;
      const v = q[d.k] ?? d.d;
      if (d.t === "num") out[d.k] = val(v, `${q.name}, ${d.l}`);
      else if (d.t === "opt") { if (v != null && v !== "") out[d.k] = val(v, `${q.name}, ${d.l}`); }
      else if (d.t === "refs") { out.refs = v || []; if (!out.refs.length && !d.none) bad.push(`${q.name}: yüz seçilmemiş`); }
      else if (d.t === "dir") { if (v) out[d.k] = v; else if (!d.none) bad.push(`${q.name}: ${d.l.toLowerCase()} seçilmemiş`); }
      else if (v != null) out[d.k] = v;
    }
    return out;
  });
  const opts = {};
  for (const d of OPTS[s.type]) { if (d.when && !d.when(s.opts)) continue; const v = s.opts[d.k] ?? d.d; if (d.t === "num") opts[d.k] = val(v, d.l); else if (d.k === "adapt") opts.adapt = +v; else if (d.t !== "heat" && v != null) opts[d.k] = v; }
  const { level = "medium", size, refine = [], curved = 1 } = s.mesh, mesh = { ...(level === "size" ? { size: val(size, "Eleman boyu") } : { level }), curved: !!curved, refine: refine.filter((r) => r.refs?.length).map((r) => ({ refs: r.refs, size: val(r.size, "Yerel eleman boyu") })) };
  if (level === "size" && !(mesh.size > 0)) bad.push("Eleman boyu sıfırdan büyük olmalı");
  const study = { type: s.type, bodies: Object.fromEntries(here.map((q) => [q.b.id, material(doc, q.mat) || {}])), fixtures: only || !heldBy(s.type) ? [] : items("fixtures"), loads: only ? [] : items("loads").filter((q) => loadFits(s.type, q.kind)), pairs: items("pairs").map(({ mu, ...q }) => (mu && s.type === "static" ? { ...q, mu } : q)), contact: s.contact, ...(s.type === "static" && s.contact === "contact" && s.mu ? { mu: val(s.mu, "Sürtünme katsayısı") } : {}), mesh, opts, ...(opts.shell ? { shell: 1, thick: opts.thick } : {}), ...(only ? { only } : {}) };
  if (s.opts.heat && !only && OPTS[s.type].some((d) => d.k === "heat" && (!d.when || d.when(s.opts)))) {
    const h = doc.studies.find((q) => q.id === s.opts.heat && q.type === "thermal");
    if (!h) bad.push("Sıcaklıkların alınacağı ısı analizi silinmiş");
    else { const r = toSolver(doc, bodies, { ...h, off: s.off }); if (r.error) bad.push(`${h.name}: ${r.error}`); else study.thermal = r.study; }
  }
  return bad.length ? { error: bad[0] } : { study };
}
export const defaults = (def) => Object.fromEntries(def.params.filter((d) => d.d !== undefined).map((d) => [d.k, d.d]));
// What is still missing before a study can run, in words
export function missing(doc, bodies, s) {
  const out = [], here = bodiesIn(doc, bodies, s);
  if (!here.length) return [bodies.some((b) => !b.solid && b.faces?.length) ? "Modelde katı gövde yok. Yüzeyler için Seçenekler bölümünden kabuğu açın" : "Modelde katı gövde yok"];
  if (here.some((q) => !q.mat)) out.push("Malzeme seçin");
  if (["static", "buckling", "fatigue"].includes(s.type) && !s.fixtures.some((q) => !q.skip)) out.push("Mesnet ekleyin");
  const L = s.loads.filter((q) => !q.skip && loadFits(s.type, q.kind));
  if (!["modal", "drop"].includes(s.type) && !L.length && !(s.opts.heat || s.fixtures.some((q) => q.kind === "disp"))) out.push(s.type === "thermal" ? "Isı kaynağı veya sıcaklık ekleyin" : "Yük ekleyin");
  return out;
}
