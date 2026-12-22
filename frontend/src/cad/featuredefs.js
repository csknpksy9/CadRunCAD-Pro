// What the property panel shows for each kind of feature.
// t: num (number or =formula) | len (more than 0) | sel (o: choices) | bool | ref (one thing) | refs (several) | text; acc: what may be picked; when: shown only if
const JOIN = { k: "op", l: "İşlem", d: "add", t: "sel", o: [["add", "Ekle (birleştir)"], ["cut", "Kes"], ["common", "Kesişimi bırak"], ["new", "Ayrı gövde"]] };
// The same, for features that can also make a sheet without thickness
const MAKE = { ...JOIN, o: [...JOIN.o, ["surf", "Yüzey (kalınlıksız)"]] };
const AREAS = { k: "areas", l: "Bölgeler", t: "areas", none: "Bütün kapalı şekiller" };
const SKETCH = { k: "sketch", l: "Taslak", t: "ref", acc: ["sketch"], id: true };
const FLIP = { k: "flip", l: "Ters yön", d: 0, t: "bool" };
const WHAT = { k: "feats", l: "Özellikler", t: "feats", acc: ["feature"] };

const SIDE = { t: "ref", acc: ["face", "edge", "plane"] };
export const SOLID = {
  component: { label: "Bileşen", icon: "Package", params: [{ k: "fixed", l: "Yerinde sabit", d: 0, t: "bool" }, { k: 3, l: "X", t: "at" }, { k: 7, l: "Y", t: "at" }, { k: 11, l: "Z", t: "at" }] },
  mate: { label: "İlişki", icon: "Link2", params: [{ k: "k", l: "Tür", d: "coincident", t: "sel", o: [["coincident", "Çakışık"], ["concentric", "Eş merkezli"], ["distance", "Mesafe"], ["angle", "Açı"], ["parallel", "Paralel"], ["perpendicular", "Dik"], ["tangent", "Teğet"]], when: (p) => p.k !== "lock" }, { ...SIDE, k: "a", l: "Birinci" }, { ...SIDE, k: "b", l: "İkinci" },
    { k: "d", l: "Mesafe", d: 10, t: "num", when: (p) => p.k === "distance" }, { k: "angle", l: "Açı°", d: 45, t: "num", when: (p) => p.k === "angle" }, { k: "flip", l: "Ters çevir", d: 0, t: "bool", when: (p) => !["lock", "angle"].includes(p.k) }] },
  sketch: { label: "Taslak", icon: "PencilRuler", params: [{ k: "plane", l: "Düzlem", t: "ref", acc: ["plane"] }, { k: "d", in: "plane", l: "Düzlemden uzaklık", d: 0, t: "num", when: (p) => !!p.plane?.std }] },
  extrude: { label: "Extrude", icon: "ArrowUpFromLine", params: [SKETCH, { ...AREAS, when: (p) => !(p.thin > 0) && p.op !== "surf" }, MAKE,
    { k: "end", l: "Bitiş", d: "blind", t: "sel", o: [["blind", "Verilen boy"], ["sym", "Ortadan iki yana"], ["all", "Tümünden geç"], ["face", "Seçilen yüze kadar"]] },
    { k: "h", l: "Boy", d: 20, t: "len", when: (p) => !["all", "face"].includes(p.end) },
    { k: "h2", l: "Öbür yönde boy", d: 0, t: "num", when: (p) => (p.end || "blind") === "blind" },
    { k: "upto", l: "Bitiş yüzü", t: "ref", acc: ["face"], when: (p) => p.end === "face" },
    { k: "both", l: "İki yönde", d: 0, t: "bool", when: (p) => p.end === "all" },
    { ...FLIP, when: (p) => !["sym", "face"].includes(p.end) }, { k: "taper", l: "Eğim açısı°", d: 0, t: "num", when: (p) => p.end !== "face" && !(p.thin > 0) },
    { k: "from", l: "Başlangıç uzaklığı", d: 0, t: "num" }, { k: "thin", l: "Duvar kalınlığı (0: dolu)", d: 0, t: "num", when: (p) => p.end !== "face" }, { k: "side", l: "Duvarın yeri", d: "mid", t: "sel", o: [["mid", "Çizginin iki yanında"], ["in", "Bir yanında"], ["out", "Öbür yanında"]], when: (p) => p.end !== "face" && (p.thin > 0 || typeof p.thin === "string") }] },
  revolve: { label: "Revolve", icon: "Rotate3d", params: [SKETCH, { ...AREAS, when: (p) => p.op !== "surf" }, MAKE, { k: "axis", l: "Eksen", t: "ref", acc: ["axis"], none: "Taslaktaki eksen çizgisi" }, { k: "angle", l: "Açı°", d: 360, t: "len" }, { k: "sym", l: "Ortadan iki yana", d: 0, t: "bool" }, FLIP] },
  sweep: { label: "Süpürme", icon: "Spline", params: [{ ...SKETCH, l: "Profil", when: (p) => !p.round }, { k: "d", l: "Dış çap", d: 10, t: "len", when: (p) => !!p.round }, { k: "wall", l: "Boru et kalınlığı (0: dolu)", d: 0, t: "num", when: (p) => !!p.round }, { k: "path", l: "Yol", t: "ref", acc: ["path"], id: true, when: (p) => !p.refs }, { k: "refs", l: "Yol kenarları", t: "refs", acc: ["edge"], when: (p) => !!p.refs }, MAKE, { k: "frenet", l: "Yolla birlikte burul", d: 0, t: "bool" }] },
  loft: { label: "Loft", icon: "Combine", params: [{ k: "sketches", l: "Kesitler", t: "refs", acc: ["sketch"], id: true }, { k: "guides", l: "Kılavuz eğriler", t: "refs", acc: ["sketch"], id: true, none: "Yok" }, MAKE, { k: "ruled", l: "Düz geçiş", d: 0, t: "bool" }] },
  patch: { label: "Yama", icon: "Bandage", params: [{ ...SKETCH, when: (p) => !!p.sketch }, { k: "refs", l: "Kenarlar", t: "refs", acc: ["edge"], when: (p) => !p.sketch }, { k: "smooth", l: "Komşularına yumuşak geç", d: 0, t: "bool", when: (p) => !p.sketch }] },
  offsurf: { label: "Yüzey Öteleme", icon: "Layers2", params: [{ k: "refs", l: "Yüzler", t: "refs", acc: ["face"] }, { k: "d", l: "Mesafe", d: 5, t: "num" }, FLIP] },
  trim: { label: "Yüzey Kırpma", icon: "Scissors", params: [{ k: "tool", l: "Kesen", t: "ref", acc: ["plane", "face"] }, { k: "flip", l: "Öbür taraf kalsın", d: 0, t: "bool" }, { k: "both", l: "İki taraf da kalsın", d: 0, t: "bool", when: (p) => !p.flip }] },
  knit: { label: "Dikiş", icon: "Combine", params: [{ k: "tol", l: "Boşluk toleransı", d: 0.01, t: "len" }, { k: "solid", l: "Kapalıysa katı yap", d: 1, t: "bool" }] },
  thicken: { label: "Kalınlaştırma", icon: "Layers", params: [{ k: "t", l: "Kalınlık", d: 2, t: "len" }, { k: "side", l: "Yön", d: "out", t: "sel", o: [["out", "Bir yanda"], ["in", "Öbür yanda"], ["mid", "İki yanda"]] }, { ...JOIN, d: "new", o: JOIN.o.filter(([k]) => k !== "common") }, { k: "stay", l: "Yüzey de kalsın", d: 0, t: "bool" }] },
  smbase: { label: "Sac", icon: "Square", params: [SKETCH, { ...JOIN, d: "new", o: JOIN.o.filter(([k]) => ["add", "new"].includes(k)) }, { k: "t", l: "Kalınlık", d: 2, t: "len" }, { k: "r", l: "Büküm iç yarıçapı", d: 2, t: "len", when: (p) => p.w != null }, { k: "w", l: "Genişlik", d: 50, t: "len", when: (p) => p.w != null }, { k: "sym", l: "Ortadan iki yana", d: 0, t: "bool", when: (p) => p.w != null }, { ...FLIP, l: "Kalınlık öbür yana" }] },
  smflange: { label: "Büküm", icon: "CornerDownRight", params: [{ k: "refs", l: "Kenarlar", t: "refs", acc: ["edge"] }, { k: "h", l: "Dıştan boy", d: 20, t: "len" }, { k: "angle", l: "Açı°", d: 90, t: "len" }, { k: "r", l: "İç yarıçap", d: 2, t: "len" }, { k: "g0", l: "Baştan boşluk", d: 0, t: "num" }, { k: "g1", l: "Sondan boşluk", d: 0, t: "num" }, { ...FLIP, l: "Öbür yöne bük" }] },
  smflat: { label: "Açınım", icon: "Maximize", params: [{ k: "face", l: "Yerinde kalan yüz", t: "ref", acc: ["face"] }, { k: "k", l: "K katsayısı", d: 0.44, t: "len" }] },
  fillet: { label: "Fillet", icon: "CornerDownRight", params: [{ k: "refs", l: "Kenarlar", t: "refs", acc: ["edge", "face"] }, { k: "kind", l: "Tür", d: "equal", t: "sel", o: [["equal", "Sabit yarıçap"], ["var", "Uçtan uca değişen"]] }, { k: "r", l: "Yarıçap", d: 2, t: "len" }, { k: "r2", l: "Öbür uçta yarıçap", d: 2, t: "len", when: (p) => p.kind === "var" }, { k: "turn", l: "Uçları değiştir", d: 0, t: "bool", when: (p) => p.kind === "var" }] },
  chamfer: { label: "Pah", icon: "TriangleRight", params: [{ k: "refs", l: "Kenarlar", t: "refs", acc: ["edge", "face"] }, { k: "kind", l: "Tür", d: "equal", t: "sel", o: [["equal", "Eşit mesafe"], ["two", "İki mesafe"], ["angle", "Mesafe ve açı"]] }, { k: "d", l: "Mesafe", d: 2, t: "len" }, { k: "d2", l: "İkinci mesafe", d: 2, t: "len", when: (p) => p.kind === "two" }, { k: "angle", l: "Açı°", d: 45, t: "len", when: (p) => p.kind === "angle" }] },
  shell: { label: "Kabuk", icon: "PackageOpen", params: [{ k: "refs", l: "Açık yüzler", t: "refs", acc: ["face"] }, { k: "t", l: "Et kalınlığı", d: 2, t: "len" }, { k: "out", l: "Dışa doğru", d: 0, t: "bool" }] },
  draft: { label: "Eğim", icon: "Triangle", params: [{ k: "refs", l: "Eğilecek yüzler", t: "refs", acc: ["face"] }, { k: "neutral", l: "Sabit kalan düzlem", t: "ref", acc: ["plane"] }, { k: "angle", l: "Açı°", d: 3, t: "len" }, FLIP] },
  hole: { label: "Delik", icon: "CircleDot", params: [{ ...SKETCH, l: "Noktalar", when: (p) => !!p.sketch }, { k: "face", l: "Yüz", t: "ref", acc: ["face"], when: (p) => !p.sketch }, { k: "u", l: "Yatay konum", d: 0, t: "num", when: (p) => !p.sketch }, { k: "v", l: "Düşey konum", d: 0, t: "num", when: (p) => !p.sketch },
    { k: "size", l: "Vida", d: "", t: "sel", o: [["", "Yok"], ...["M3", "M4", "M5", "M6", "M8", "M10", "M12", "M16", "M20", "M24"].map((m) => [m, m])] },
    { k: "kind", l: "Tür", d: "simple", t: "sel", o: [["simple", "Düz (geçiş deliği)"], ["tap", "Diş dibi (kılavuz)"], ["cbore", "Silindirik havşa"], ["csink", "Konik havşa"]] },
    { k: "d", l: "Çap", d: 10, t: "len" }, { k: "depth", l: "Derinlik (0: boydan)", d: 0, t: "num" }, { k: "tip", l: "Uç açısı°", d: 118, t: "num", when: (p) => !!p.depth },
    { k: "cd", l: "Havşa çapı", d: 18, t: "len", when: (p) => ["cbore", "csink"].includes(p.kind) }, { k: "ch", l: "Havşa derinliği", d: 11, t: "len", when: (p) => p.kind === "cbore" }, { k: "ca", l: "Havşa açısı°", d: 90, t: "len", when: (p) => p.kind === "csink" }, FLIP] },
  linear: { label: "Doğrusal Desen", icon: "Grid2x2", params: [WHAT, { k: "dir", l: "Yön", t: "ref", acc: ["axis"] }, { k: "count", l: "Adet", d: 3, t: "len" }, { k: "step", l: "Aralık", d: 20, t: "num" }, FLIP, { k: "dir2", l: "İkinci yön", t: "ref", acc: ["axis"], none: "Yok" }, { k: "count2", l: "Adet (2)", d: 1, t: "len", when: (p) => !!p.dir2 }, { k: "step2", l: "Aralık (2)", d: 20, t: "num", when: (p) => !!p.dir2 }, { k: "flip2", l: "Ters yön (2)", d: 0, t: "bool", when: (p) => !!p.dir2 }] },
  circular: { label: "Dairesel Desen", icon: "RotateCw", params: [WHAT, { k: "axis", l: "Eksen", t: "ref", acc: ["axis"] }, { k: "count", l: "Adet", d: 6, t: "len" }, { k: "angle", l: "Toplam açı°", d: 360, t: "num" }] },
  moveface: { label: "Yüz Taşıma", icon: "MoveUp", params: [{ k: "refs", l: "Yüzler", t: "refs", acc: ["face"] }, { k: "d", l: "Dışa doğru", d: 5, t: "len" }, { ...FLIP, l: "İçe doğru" }] },
  delface: { label: "Yüz Silme", icon: "Eraser", params: [{ k: "refs", l: "Silinen yüzler", t: "refs", acc: ["face"] }] },
  rib: { label: "Nervür", icon: "TriangleRight", params: [SKETCH, { k: "t", l: "Kalınlık", d: 5, t: "len" }, FLIP] },
  helix: { label: "Helis", icon: "Tornado", params: [{ k: "base", l: "Taban düzlemi", t: "ref", acc: ["plane"] }, { k: "u", l: "Merkez yatay", d: 0, t: "num" }, { k: "v", l: "Merkez düşey", d: 0, t: "num" }, { k: "r", l: "Yarıçap", d: 10, t: "len" }, { k: "pitch", l: "Hatve", d: 5, t: "len" }, { k: "turns", l: "Tur sayısı", d: 5, t: "len" }, { k: "left", l: "Sol helis", d: 0, t: "bool" }, { k: "cone", l: "Koniklik açısı°", d: 0, t: "num" }] },
  split: { label: "Gövde Bölme", icon: "Scissors", params: [{ k: "about", l: "Bölen düzlem", t: "ref", acc: ["plane"] }, { k: "keep", l: "Kalan", d: "both", t: "sel", o: [["both", "İki parça da"], ["front", "Düzlemin önündeki"], ["back", "Düzlemin arkasındaki"]] }] },
  scale: { label: "Ölçekleme", icon: "Scaling", params: [{ k: "k", l: "Katsayı", d: 2, t: "len" }, { k: "origin", l: "Başlangıç noktasına göre", d: 0, t: "bool" }] },
  curvepat: { label: "Eğri Deseni", icon: "Waypoints", params: [WHAT, { k: "path", l: "Yol", t: "ref", acc: ["path"], id: true, when: (p) => !p.refs }, { k: "refs", l: "Yol kenarları", t: "refs", acc: ["edge"], when: (p) => !!p.refs }, { k: "count", l: "Adet", d: 5, t: "len" }, { k: "even", l: "Yola eşit yay", d: 1, t: "bool" }, { k: "step", l: "Aralık", d: 20, t: "len", when: (p) => p.even === 0 }] },
  pointpat: { label: "Nokta Deseni", icon: "Grip", params: [WHAT, { ...SKETCH, l: "Noktalar" }] },
  mirror: { label: "Ayna", icon: "FlipHorizontal2", params: [WHAT, { k: "about", l: "Ayna düzlemi", t: "ref", acc: ["plane"] }] },
  plane: { label: "Düzlem", icon: "Square", params: [{ k: "kind", l: "Tür", d: "offset", t: "sel", o: [["offset", "Uzaklıkta"], ["mid", "İki yüzün ortası"], ["angle", "Kenar etrafında açılı"]] }, { k: "base", l: "Dayanak", t: "ref", acc: ["plane"] }, { k: "other", l: "İkinci yüz", t: "ref", acc: ["plane"], when: (p) => p.kind === "mid" }, { k: "axis", l: "Kenar", t: "ref", acc: ["axis"], when: (p) => p.kind === "angle" }, { k: "d", l: "Uzaklık", d: 20, t: "num", when: (p) => (p.kind || "offset") === "offset" }, { k: "angle", l: "Açı°", d: 45, t: "num", when: (p) => p.kind === "angle" }, { ...FLIP, when: (p) => (p.kind || "offset") === "offset" }] },
};
// Density in g/cm3
export const MATERIALS = { "Çelik": 7.85, "Paslanmaz çelik": 8, "Dökme demir": 7.2, "Alüminyum": 2.7, "Pirinç": 8.5, "Bakır": 8.96, "Titanyum": 4.5, "POM": 1.41, "Naylon (PA)": 1.14, "ABS": 1.05, "PLA": 1.24 };
// The same feature types also exist in files from before sketches, with other parameters.
const MARK = { extrude: ["sketch"], revolve: ["sketch"], fillet: ["refs"], chamfer: ["refs"], shell: ["refs"], mirror: ["about"], hole: ["face", "sketch"] };
export const isSolid = (f) => (MARK[f.type] ? MARK[f.type].some((k) => k in f.params) : f.type in SOLID);

// Metric screws: [clearance hole (ISO 273 medium), tap drill (coarse pitch), counterbore for a socket head: diameter, depth, countersink diameter]
export const SCREWS = {
  M3: [3.4, 2.5, 6.5, 3.4, 6.6], M4: [4.5, 3.3, 8, 4.4, 9], M5: [5.5, 4.2, 10, 5.4, 11], M6: [6.6, 5, 11, 6.4, 13.2], M8: [9, 6.8, 15, 8.6, 17.2],
  M10: [11, 8.5, 18, 10.6, 21.6], M12: [13.5, 10.2, 20, 12.6, 26], M16: [17.5, 14, 26, 16.6, 33], M20: [22, 17.5, 33, 20.6, 40], M24: [26, 21, 40, 24.8, 48],
};
export function screwed(p) {
  const s = SCREWS[p.size];
  if (!s) return p;
  return { ...p, d: p.kind === "tap" ? s[1] : s[0], ...(p.kind === "cbore" ? { cd: s[2], ch: s[3] } : p.kind === "csink" ? { cd: s[4], ca: 90 } : {}) };
}
