// Work areas: what is drawn, designed, analysed or machined has its own tabs and menus, so that only those of the work at hand are on screen.
// tabs: the first one opens with the area; a tab may serve several areas. menus: beside those that are always there. tools: the left bar, if not the usual one.
const LOOK = [["MEASURE3D", "Ölç", "Ruler"], ["MASSPROP", "Kütle ve Hacim", "Scale3d"], ["SECTION3D", "Kesit Görünüşü", "SquareSplitHorizontal"], "-", ["ISO", "İzometrik Bakış", "Axis3d"], ["VSEDGES", "Kenarlı Gölgeli", "BoxSelect"], ["VSWIRE", "Tel Kafes", "Grid3x3"]];
export const AREAS = [
  { id: "2d", label: "2B Çizim", icon: "PencilRuler", color: "#00E5FF", tip: "2B CAD: çizgi, ölçü, yazı, katman, blok", tabs: ["giris", "ekle", "olculendirme", "parametrik", "gorunum", "cikti", "yonet", "express", "murekkep"], menus: ["ekle", "bicim", "araclar", "ciz", "degistir", "olcu", "parametrik"] },
  { id: "3d", label: "3B ve Yüzey", icon: "Box", color: "#5AB0FF", tip: "3B parça, yüzey, sac, profil ve montaj tasarımı", tabs: ["3b", "unsur", "yuzey", "sac", "profil", "montaj", "hesapla", "kalip", "mesh", "dogrudan", "mbd", "goruntu", "isaret"], menus: ["model3b", "unsurlar", "yuzeysac", "profil", "montaj", "mesh", "mbd", "hesapla"] },
  { id: "resim", label: "Teknik Resim", icon: "FileText", color: "#FFD60A", tip: "Pafta, antet, modelden görünüşler, ölçü ve toleranslar", tabs: ["teknik", "olculendirme", "giris", "cikti"], menus: ["teknik", "olcu", "ciz", "degistir", "bicim"] },
  { id: "cae", label: "Analiz (CAE)", icon: "ChartColumnBig", color: "#30D158", tip: "Mühendislik hesapları: makine elemanları, dayanım, ısı ve titreşim analizleri", tabs: ["makine", "hazirlik", "sim", "hesapla"], menus: ["makine", "analiz", "hesapla"], tools: LOOK },
  { id: "cam", label: "Üretim (CAM)", icon: "Factory", color: "#FF9F0A", tip: "Tezgah, takım yolları ve G-kodu", tabs: ["cam"], menus: ["cam", "hesapla"], tools: LOOK },
];
// Tabs that are not shown until they are switched on or one of their commands is used
export const TABS_OFF = new Set(["kalip", "mesh", "dogrudan", "mbd", "isaret", "murekkep", "goruntu", "yonet", "express"]);

const ALWAYS = ["dosya", "duzen", "gorunum", "yardim"], DRAWING = ["ciz", "degistir", "olcu", "parametrik"];
export const areaBy = (id) => AREAS.find((a) => a.id === id) || AREAS[0];
// The area a tab belongs to, seen from the area the user is in: a shared tab does not lead away. A sketch belongs to where it was opened.
export const areaOfTab = (tab, now) => (tab === "taslak" || areaBy(now).tabs.includes(tab) ? now : AREAS.find((a) => a.tabs.includes(tab))?.id || now);
export function menusOf(MENUS, { area, allTabs, sketch }) {
  if (allTabs) return MENUS;
  const own = new Set([...ALWAYS, ...areaBy(area).menus, ...(sketch ? DRAWING : [])]);
  return MENUS.filter((m) => own.has(m.id));
}
// The items of a menu that make sense in the view on screen, without separators left over. m: "2d" | "3d", or "all" for what has its own menu in another area
export function itemsOf(menu, mode, all) {
  const L = [];
  for (const it of menu.items) if (it === "-" ? L.length && L[L.length - 1] !== "-" : all || !it.m || it.m === mode) L.push(it);
  if (L[L.length - 1] === "-") L.pop();
  return L;
}
