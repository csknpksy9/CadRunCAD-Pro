// Menu bar and ribbon definitions (AutoCAD classic layout, Turkish labels).
export const MENUS = [
  { id: "dosya", label: "Dosya", items: [
    { l: "Yeni", c: "NEW", k: "Ctrl+N" }, { l: "Aç...", c: "OPEN", k: "Ctrl+O" }, { l: "Projelerim (Bulut)", c: "PROJECTS" }, "-",
    { l: "Kaydet", c: "QSAVE", k: "Ctrl+S" }, { l: "Farklı Kaydet (.ocad)", c: "SAVEAS" }, { l: "Çizimi Yeniden Adlandır", c: "RENAME" }, "-",
    { l: "Dışa Aktar → STEP (.stp)", c: "EXPORTSTEP", strong: true }, { l: "Dışa Aktar → DXF", c: "EXPORTDXF" }, { l: "Dışa Aktar → STL", c: "EXPORTSTL" }, { l: "Dışa Aktar → IGES", c: "EXPORTIGES" }, "-",
    { l: "İçe Aktar (STEP, IGES, STL, OBJ, DXF, SVG...)", c: "IMPORT" }, "-", { l: "Native Masaüstü Sürüm", c: "NATIVE" },
  ] },
  { id: "duzen", label: "Düzen", items: [
    { l: "Geri Al", c: "U", k: "Ctrl+Z" }, { l: "Yinele", c: "REDO", k: "Ctrl+Y" }, "-", { l: "Tümünü Seç", c: "SELECTALL", k: "Ctrl+A" }, { l: "Sil", c: "ERASE", k: "Del" },
  ] },
  { id: "gorunum", label: "Görünüm", items: [
    { l: "Zoom Kapsam", c: "ZE", k: "Çift orta tık" }, { l: "Zoom Pencere", c: "ZOOM" }, { l: "Yeniden Çiz", c: "REGEN" }, "-",
    { l: "2B Çizim Çalışma Alanı", c: "2D" }, { l: "3B Modelleme Çalışma Alanı", c: "3D" }, "-",
    { l: "Üst Görünüş", c: "-VIEWTOP" }, { l: "Ön Görünüş", c: "-VIEWFRONT" }, { l: "Sağ Görünüş", c: "-VIEWRIGHT" }, { l: "Sol Görünüş", c: "-VIEWLEFT" }, { l: "GB İzometrik", c: "-VIEWSWISO" }, { l: "GD İzometrik", c: "-VIEWSEISO" }, "-",
    { l: "Tel Kafes", c: "VSWIRE" }, { l: "Gölgeli", c: "VSSHADED" }, { l: "Kenarlı Gölgeli", c: "VSEDGES" },
  ] },
  { id: "ekle", label: "Ekle", items: [
    { l: "3B Dosya (STEP/IGES/BREP)", c: "IMPORT" }, { l: "Mesh (STL/OBJ/3MF/GLTF/PLY)", c: "IMPORT" }, { l: "2B Çizim (DXF/SVG)", c: "IMPORT" },
  ] },
  { id: "bicim", label: "Biçim", items: [
    { l: "Katman Yöneticisi...", c: "LAYER" }, { l: "Ölçü / Metin Boyutu...", c: "LAYER" },
  ] },
  { id: "araclar", label: "Araçlar", items: [
    { l: "Mesafe", c: "DIST" }, { l: "Alan", c: "AREA" }, { l: "Nokta Koordinatı", c: "ID" }, { l: "Listele", c: "LIST" }, { l: "Kütle Özellikleri (3B)", c: "MASSPROP" }, "-",
    { l: "Nesne Kenetleme (F3)", c: "OSNAP" }, { l: "Izgara (F7)", c: "GRID" }, { l: "Orto (F8)", c: "ORTHO" }, { l: "Kenetleme (F9)", c: "SNAP" }, { l: "Polar (F10)", c: "POLAR" },
  ] },
  { id: "ciz", label: "Çiz", items: [
    { l: "Line", c: "LINE", k: "L" }, { l: "Construction Line", c: "XLINE", k: "XL" }, { l: "Polyline", c: "PLINE", k: "PL" }, { l: "Polygon", c: "POLYGON", k: "POL" }, { l: "Rectangle", c: "RECTANG", k: "REC" }, "-",
    { l: "Arc", c: "ARC", k: "A" }, { l: "Circle", c: "CIRCLE", k: "C" }, { l: "Ellipse", c: "ELLIPSE", k: "EL" }, { l: "Spline", c: "SPLINE", k: "SPL" }, { l: "Point", c: "POINT", k: "PO" }, "-",
    { l: "Hatch", c: "HATCH", k: "H" }, { l: "Text", c: "TEXT", k: "DT" }, { l: "Multiline Text", c: "MTEXT", k: "MT" }, "-",
    { l: "Modelleme → Kutu", c: "BOX" }, { l: "Modelleme → Silindir", c: "CYLINDER" }, { l: "Modelleme → Küre", c: "SPHERE" }, { l: "Modelleme → Koni", c: "CONE" }, { l: "Modelleme → Torus", c: "TORUS" }, { l: "Modelleme → Kama", c: "WEDGE" },
    { l: "Modelleme → Extrude", c: "EXTRUDE", k: "EXT" }, { l: "Modelleme → Revolve", c: "REVOLVE", k: "REV" },
  ] },
  { id: "olcu", label: "Ölçü", items: [
    { l: "Doğrusal", c: "DIMLINEAR", k: "DLI" }, { l: "Hizalı", c: "DIMALIGNED", k: "DAL" }, { l: "Yarıçap", c: "DIMRADIUS", k: "DRA" }, { l: "Çap", c: "DIMDIAMETER", k: "DDI" }, { l: "Açısal", c: "DIMANGULAR", k: "DAN" }, "-", { l: "Kılavuz Çizgisi", c: "LEADER", k: "LE" },
  ] },
  { id: "degistir", label: "Değiştir", items: [
    { l: "Move", c: "MOVE", k: "M" }, { l: "Copy", c: "COPY", k: "CO" }, { l: "Rotate", c: "ROTATE", k: "RO" }, { l: "Scale", c: "SCALE", k: "SC" }, { l: "Mirror", c: "MIRROR", k: "MI" }, { l: "Stretch", c: "STRETCH", k: "S" }, "-",
    { l: "Erase", c: "ERASE", k: "E" }, { l: "Offset", c: "OFFSET", k: "O" }, { l: "Trim", c: "TRIM", k: "TR" }, { l: "Extend", c: "EXTEND", k: "EX" }, { l: "Break", c: "BREAK", k: "BR" }, { l: "Join", c: "JOIN", k: "J" }, "-",
    { l: "Fillet", c: "FILLET", k: "F" }, { l: "Chamfer", c: "CHAMFER", k: "CHA" }, { l: "Array", c: "ARRAY", k: "AR" }, { l: "Explode", c: "EXPLODE", k: "X" }, "-",
    { l: "3B → Union", c: "UNION" }, { l: "3B → Subtract", c: "SUBTRACT" }, { l: "3B → Intersect", c: "INTERSECT" }, { l: "3B → Kenar Fillet", c: "FILLETEDGE" }, { l: "3B → Kenar Chamfer", c: "CHAMFEREDGE" },
    { l: "3B → Delik", c: "HOLE" }, { l: "3B → Kabuk", c: "SHELL" }, { l: "3B → Desen", c: "PATTERN3D" }, { l: "3B → Taşı", c: "MOVE3D" }, { l: "3B → Döndür", c: "ROTATE3D" }, { l: "3B → Ayna", c: "MIRROR3D" },
  ] },
  { id: "yardim", label: "Yardım", items: [{ l: "Komut Listesi", c: "HELP", k: "F1" }, { l: "Native Sürüm Kaynak Kodu", c: "NATIVE" }, { l: "Hakkında", c: "ABOUT" }] },
];

// Ribbon: tab -> panels -> tools [command, label, icon, big?]
export const RIBBON = {
  giris: { label: "Giriş", panels: [
    { title: "Çiz", tools: [["LINE", "Line", "Slash", 1], ["PLINE", "Polyline", "Waypoints", 1], ["CIRCLE", "Circle", "Circle", 1], ["ARC", "Arc", "Rainbow", 1], ["RECTANG", "Rectang", "Square"], ["POLYGON", "Polygon", "Hexagon"], ["ELLIPSE", "Ellipse", "Egg"], ["SPLINE", "Spline", "Spline"], ["HATCH", "Hatch", "Hash"], ["XLINE", "XLine", "MoveDiagonal"], ["POINT", "Point", "Dot"]] },
    { title: "Değiştir", tools: [["MOVE", "Move", "Move"], ["ROTATE", "Rotate", "RotateCw"], ["TRIM", "Trim", "Scissors"], ["EXTEND", "Extend", "ArrowRightToLine"], ["COPY", "Copy", "Copy"], ["MIRROR", "Mirror", "FlipHorizontal2"], ["FILLET", "Fillet", "CornerDownRight"], ["CHAMFER", "Chamfer", "TriangleRight"], ["STRETCH", "Stretch", "StretchHorizontal"], ["SCALE", "Scale", "Scaling"], ["ARRAY", "Array", "LayoutGrid"], ["OFFSET", "Offset", "Layers2"], ["ERASE", "Erase", "Eraser"], ["EXPLODE", "Explode", "Bomb"], ["JOIN", "Join", "Link"], ["BREAK", "Break", "Unlink"]] },
    { title: "Açıklama", tools: [["MTEXT", "Metin", "Type", 1], ["DIMLINEAR", "Ölçü", "Ruler", 1], ["LEADER", "Kılavuz", "MessageSquareText"]] },
    { title: "Katmanlar", layers: true, tools: [["LAYER", "Katman Özellikleri", "Layers", 1]] },
  ] },
  ekle: { label: "Ekle", panels: [
    { title: "İçe Aktar", tools: [["IMPORT", "Dosya İçe Aktar", "FileInput", 1], ["OPEN", "Proje Aç", "FolderOpen", 1], ["PROJECTS", "Projelerim", "Cloud", 1]] },
    { title: "Dışa Aktar", tools: [["EXPORTSTEP", "STEP (.stp)", "PackageCheck", 1], ["EXPORTDXF", "DXF", "FileCode2", 1], ["EXPORTSTL", "STL", "Printer", 1], ["EXPORTIGES", "IGES", "FileBox", 1]] },
    { title: "Kaydet", tools: [["QSAVE", "Kaydet", "Save", 1], ["SAVEAS", ".ocad İndir", "Download", 1]] },
  ] },
  aciklama: { label: "Açıklama", panels: [
    { title: "Metin", tools: [["MTEXT", "Çok Satırlı", "Type", 1], ["TEXT", "Tek Satır", "Text", 1]] },
    { title: "Ölçüler", tools: [["DIMLINEAR", "Doğrusal", "Ruler", 1], ["DIMALIGNED", "Hizalı", "MoveDiagonal2", 1], ["DIMRADIUS", "Yarıçap", "Radius", 1], ["DIMDIAMETER", "Çap", "Diameter", 1], ["DIMANGULAR", "Açısal", "Triangle", 1]] },
    { title: "Kılavuz", tools: [["LEADER", "Kılavuz Çizgisi", "MessageSquareText", 1]] },
    { title: "Sorgula", tools: [["DIST", "Mesafe", "Ruler"], ["AREA", "Alan", "SquareDashed"], ["ID", "Koordinat", "Crosshair"], ["LIST", "Listele", "List"]] },
  ] },
  "3b": { label: "3B Modelleme", panels: [
    { title: "Temel Katılar", tools: [["BOX", "Kutu", "Box", 1], ["CYLINDER", "Silindir", "Cylinder", 1], ["SPHERE", "Küre", "Globe"], ["CONE", "Koni", "Cone"], ["TORUS", "Torus", "Donut"], ["WEDGE", "Kama", "Triangle"]] },
    { title: "Katı Oluştur", tools: [["EXTRUDE", "Extrude", "ArrowUpFromLine", 1], ["REVOLVE", "Revolve", "Rotate3d", 1]] },
    { title: "Boolean", tools: [["UNION", "Union", "SquaresUnite"], ["SUBTRACT", "Subtract", "SquaresSubtract"], ["INTERSECT", "Intersect", "SquaresIntersect"]] },
    { title: "Katı Düzenle", tools: [["FILLETEDGE", "Fillet", "CornerDownRight"], ["CHAMFEREDGE", "Chamfer", "TriangleRight"], ["HOLE", "Delik", "CircleDot"], ["SHELL", "Kabuk", "PackageOpen"], ["PATTERN3D", "Desen", "Grid2x2"], ["MOVE3D", "Taşı", "Move3d"], ["ROTATE3D", "Döndür", "Rotate3d"], ["MIRROR3D", "Ayna", "FlipHorizontal2"]] },
    { title: "Görünüm", tools: [["VSEDGES", "Kenarlı", "BoxSelect"], ["VSSHADED", "Gölgeli", "Sun"], ["VSWIRE", "Tel Kafes", "Grid3x3"], ["ISO", "İzometrik", "Axis3d"], ["MASSPROP", "Hacim", "Scale3d"]] },
    { title: "Çıktı", tools: [["EXPORTSTEP", "STEP (.stp)", "PackageCheck", 1], ["EXPORTSTL", "STL", "Printer"]] },
  ] },
};

export const PALETTE_2D = [["LINE", "Line (L)", "Slash"], ["PLINE", "Polyline (PL)", "Waypoints"], ["CIRCLE", "Circle (C)", "Circle"], ["ARC", "Arc (A)", "Rainbow"], ["RECTANG", "Rectangle (REC)", "Square"], ["POLYGON", "Polygon", "Hexagon"], ["ELLIPSE", "Ellipse", "Egg"], ["SPLINE", "Spline", "Spline"], ["HATCH", "Hatch (H)", "Hash"], ["MTEXT", "Text (T)", "Type"], "-", ["MOVE", "Move (M)", "Move"], ["COPY", "Copy (CO)", "Copy"], ["TRIM", "Trim (TR)", "Scissors"], ["OFFSET", "Offset (O)", "Layers2"], ["ERASE", "Erase (E)", "Eraser"], "-", ["DIMLINEAR", "Dimension", "Ruler"]];
export const PALETTE_3D = [["BOX", "Kutu", "Box"], ["CYLINDER", "Silindir", "Cylinder"], ["SPHERE", "Küre", "Globe"], ["EXTRUDE", "Extrude", "ArrowUpFromLine"], ["REVOLVE", "Revolve", "Rotate3d"], "-", ["UNION", "Union", "SquaresUnite"], ["SUBTRACT", "Subtract", "SquaresSubtract"], ["FILLETEDGE", "Fillet", "CornerDownRight"], ["HOLE", "Delik", "CircleDot"], "-", ["EXPORTSTEP", "STEP Dışa Aktar", "PackageCheck"]];
