// Menu bar and ribbon definitions (AutoCAD classic layout, Turkish labels).
export const MENUS = [
  { id: "dosya", label: "Dosya", items: [
    { l: "Yeni", c: "NEW", k: "Ctrl+N" }, { l: "Aç...", c: "OPEN", k: "Ctrl+O" }, { l: "Projelerim (Bulut)", c: "PROJECTS" }, "-",
    { l: "Yeni Sekme", c: "NEWTAB" }, { l: "Kaydet", c: "QSAVE", k: "Ctrl+S" }, { l: "Farklı Kaydet (.ocad)", c: "SAVEAS" }, { l: "Çizimi Yeniden Adlandır", c: "RENAME" }, "-",
    { l: "Dışa Aktar → STEP (.stp)", c: "EXPORTSTEP", strong: true }, { l: "Dışa Aktar → DXF", c: "EXPORTDXF" }, { l: "Dışa Aktar → STL", c: "EXPORTSTL" }, { l: "Dışa Aktar → IGES", c: "EXPORTIGES" }, { l: "Dışa Aktar → SVG", c: "EXPORTSVG" }, "-", { l: "Sayfa Yapısı, Antet ve Çizdir...", c: "PLOT", k: "Ctrl+P" }, { l: "Pafta Önizleme", c: "LAYOUT" }, "-",
    { l: "İçe Aktar (STEP, IGES, STL, OBJ, DXF, SVG...)", c: "IMPORT" }, "-", { l: "Native Masaüstü Sürüm", c: "NATIVE" },
  ] },
  { id: "duzen", label: "Düzen", items: [
    { l: "Geri Al", c: "U", k: "Ctrl+Z" }, { l: "Yinele", c: "REDO", k: "Ctrl+Y" }, "-", { l: "Kes", c: "CUTCLIP", k: "Ctrl+X" }, { l: "Kopyala", c: "COPYCLIP", k: "Ctrl+C" }, { l: "Taban Noktalı Kopyala", c: "COPYBASE", k: "Ctrl+Shift+C" }, { l: "Yapıştır", c: "PASTECLIP", k: "Ctrl+V" }, { l: "Orijinal Koordinatlara Yapıştır", c: "PASTEORIG" }, "-", { l: "Silineni Geri Getir (OOPS)", c: "OOPS" }, { l: "Tümünü Seç", c: "SELECTALL", k: "Ctrl+A" }, { l: "Benzerlerini Seç", c: "SELECTSIMILAR" }, { l: "Sil", c: "ERASE", k: "Del" },
  ] },
  { id: "gorunum", label: "Görünüm", items: [
    { l: "Zoom Kapsam", c: "ZE", k: "Çift orta tık" }, { l: "Zoom Pencere", c: "ZOOM" }, { l: "Yakınlaştır", c: "ZOOMIN" }, { l: "Uzaklaştır", c: "ZOOMOUT" }, { l: "Görünüm Alanları (Tek/İki)", c: "VPORTS" }, { l: "Model / Pafta", c: "LAYOUT" }, { l: "Çizgi Kalınlığı Gösterimi", c: "LWDISPLAY" }, { l: "Yeniden Çiz", c: "REGEN" }, "-",
    { l: "2B Çizim Çalışma Alanı", c: "2D" }, { l: "3B Modelleme Çalışma Alanı", c: "3D" }, "-",
    { l: "Üst Görünüş", c: "-VIEWTOP" }, { l: "Ön Görünüş", c: "-VIEWFRONT" }, { l: "Sağ Görünüş", c: "-VIEWRIGHT" }, { l: "Sol Görünüş", c: "-VIEWLEFT" }, { l: "GB İzometrik", c: "-VIEWSWISO" }, { l: "GD İzometrik", c: "-VIEWSEISO" }, "-",
    { l: "Tel Kafes", c: "VSWIRE" }, { l: "Gölgeli", c: "VSSHADED" }, { l: "Kenarlı Gölgeli", c: "VSEDGES" },
  ] },
  { id: "ekle", label: "Ekle", items: [
    { l: "Blok Ekle...", c: "INSERT", k: "I" }, { l: "Blok Oluştur...", c: "BLOCK", k: "B" }, { l: "Tablo", c: "TABLE" }, "-",
    { l: "3B Dosya (STEP/IGES/BREP)", c: "IMPORT" }, { l: "Mesh (STL/OBJ/3MF/GLTF/PLY)", c: "IMPORT" }, { l: "2B Çizim (DXF/SVG)", c: "IMPORT" },
  ] },
  { id: "bicim", label: "Biçim", items: [
    { l: "Katman Yöneticisi...", c: "LAYER" }, { l: "Ölçü Stili / Metin Boyutu...", c: "DIMSTYLE" }, "-",
    { l: "Katman Araçları → Eşle (LAYMCH)", c: "LAYMCH" }, { l: "Katman Araçları → Geçerli Yap", c: "LAYMCUR" }, { l: "Katman Araçları → Yalıt", c: "LAYISO" }, { l: "Katman Araçları → Yalıtımı Kaldır", c: "LAYUNISO" }, { l: "Katman Araçları → Kapat", c: "LAYOFF" }, { l: "Katman Araçları → Tümünü Aç", c: "LAYON" }, { l: "Katman Araçları → Kilitle", c: "LAYLCK" }, { l: "Katman Araçları → Kilidi Aç", c: "LAYULK" }, { l: "Katman Araçları → Birleştir", c: "LAYMRG" }, { l: "Katman Araçları → Sil", c: "LAYDEL" }, "-",
    { l: "Çizim Sırası", c: "DRAWORDER" }, { l: "Özellik Eşle (MATCHPROP)", c: "MATCHPROP" },
  ] },
  { id: "araclar", label: "Araçlar", items: [
    { l: "Grup Oluştur", c: "GROUP" }, { l: "Grubu Çöz", c: "UNGROUP" }, { l: "Temizle (PURGE)", c: "PURGE" }, { l: "Yinelenenleri Sil (OVERKILL)", c: "OVERKILL" }, "-", { l: "Mesafe", c: "DIST" }, { l: "Alan", c: "AREA" }, { l: "Nokta Koordinatı", c: "ID" }, { l: "Listele", c: "LIST" }, { l: "Kütle Özellikleri (3B)", c: "MASSPROP" }, "-",
    { l: "Nesne Kenetleme (F3)", c: "OSNAP" }, { l: "Izgara (F7)", c: "GRID" }, { l: "Orto (F8)", c: "ORTHO" }, { l: "Kenetleme (F9)", c: "SNAP" }, { l: "Polar (F10)", c: "POLAR" },
  ] },
  { id: "ciz", label: "Çiz", items: [
    { l: "Line", c: "LINE", k: "L" }, { l: "Construction Line", c: "XLINE", k: "XL" }, { l: "Ray", c: "RAY" }, { l: "Polyline", c: "PLINE", k: "PL" }, { l: "Polygon", c: "POLYGON", k: "POL" }, { l: "Rectangle", c: "RECTANG", k: "REC" }, "-",
    { l: "Arc", c: "ARC", k: "A" }, { l: "Circle", c: "CIRCLE", k: "C" }, { l: "Ellipse", c: "ELLIPSE", k: "EL" }, { l: "Spline", c: "SPLINE", k: "SPL" }, { l: "Point", c: "POINT", k: "PO" }, { l: "Divide", c: "DIVIDE", k: "DIV" }, { l: "Measure", c: "MEASURE", k: "ME" }, { l: "Donut", c: "DONUT", k: "DO" }, { l: "Revision Cloud", c: "REVCLOUD" }, "-",
    { l: "Block → Make", c: "BLOCK", k: "B" }, { l: "Boundary", c: "BOUNDARY", k: "BO" }, { l: "Table", c: "TABLE", k: "TB" }, "-",
    { l: "Hatch", c: "HATCH", k: "H" }, { l: "Text", c: "TEXT", k: "DT" }, { l: "Multiline Text", c: "MTEXT", k: "MT" }, "-",
    { l: "Modelleme → Kutu", c: "BOX" }, { l: "Modelleme → Silindir", c: "CYLINDER" }, { l: "Modelleme → Küre", c: "SPHERE" }, { l: "Modelleme → Koni", c: "CONE" }, { l: "Modelleme → Torus", c: "TORUS" }, { l: "Modelleme → Kama", c: "WEDGE" },
    { l: "Modelleme → Extrude", c: "EXTRUDE", k: "EXT" }, { l: "Modelleme → Revolve", c: "REVOLVE", k: "REV" },
  ] },
  { id: "olcu", label: "Ölçü", items: [
    { l: "Doğrusal", c: "DIMLINEAR", k: "DLI" }, { l: "Hizalı", c: "DIMALIGNED", k: "DAL" }, { l: "Yarıçap", c: "DIMRADIUS", k: "DRA" }, { l: "Çap", c: "DIMDIAMETER", k: "DDI" }, { l: "Açısal", c: "DIMANGULAR", k: "DAN" }, { l: "Koordinat (Ordinate)", c: "DIMORDINATE", k: "DOR" }, "-", { l: "Sürekli (Continue)", c: "DIMCONTINUE", k: "DCO" }, { l: "Taban Çizgisi (Baseline)", c: "DIMBASELINE", k: "DBA" }, { l: "Merkez İşareti", c: "DIMCENTER", k: "DCE" }, { l: "Ölçü Stili", c: "DIMSTYLE", k: "D" }, "-", { l: "Kılavuz Çizgisi", c: "LEADER", k: "LE" }, "-", { l: "Akıllı Ölçü (DIM)", c: "DIM" }, { l: "Yay Uzunluğu", c: "DIMARC" }, { l: "Kırık Yarıçap", c: "DIMJOGGED" }, { l: "Hızlı Ölçü (QDIM)", c: "QDIM" }, { l: "Ölçü Aralığı Ayarla", c: "DIMSPACE" }, { l: "Ölçü Metni Konumu", c: "DIMTEDIT" }, { l: "Kontrol Ölçüsü", c: "DIMINSPECT" }, { l: "Eksen Çizgisi", c: "CENTERLINE" },
  ] },
  { id: "teknik", label: "Teknik Resim", items: [
    { l: "Boyut Toleransı ve Geçme...", c: "DIMTOL" }, { l: "Geçme Sorgula (ISO 286)", c: "FITS" }, "-", { l: "Geometrik Tolerans...", c: "TOLERANCE", k: "TOL" }, { l: "Referans (Datum)...", c: "DATUM" }, "-",
    { l: "Yüzey Dokusu...", c: "ROUGHNESS" }, { l: "Kaynak...", c: "WELD" }, { l: "Kenar Durumu...", c: "EDGE" }, { l: "Diş (Vida)", c: "THREAD" }, "-",
    { l: "Parça Numarası (Balon)...", c: "BALLOON" }, { l: "Parça Listesi", c: "PARTSLIST" }, "-", { l: "3B Modelden Görünüşler", c: "VIEWBASE" }, { l: "Kesit Görünüş", c: "SECTIONVIEW" }, { l: "Detay Görünüş", c: "DETAILVIEW" }, { l: "Görünüşleri Güncelle", c: "VIEWUPDATE" }, "-", { l: "Kesit Çizgisi...", c: "SECTIONMARK" }, { l: "Kırılma Çizgisi", c: "BREAKLINE" }, "-", { l: "Sembolü Düzenle", c: "SYMEDIT" }, { l: "Sayfa Yapısı ve Antet...", c: "PLOT" },
  ] },
  { id: "degistir", label: "Değiştir", items: [
    { l: "Move", c: "MOVE", k: "M" }, { l: "Copy", c: "COPY", k: "CO" }, { l: "Rotate", c: "ROTATE", k: "RO" }, { l: "Scale", c: "SCALE", k: "SC" }, { l: "Mirror", c: "MIRROR", k: "MI" }, { l: "Stretch", c: "STRETCH", k: "S" }, "-",
    { l: "Align", c: "ALIGN", k: "AL" }, { l: "Lengthen", c: "LENGTHEN", k: "LEN" }, "-", { l: "Erase", c: "ERASE", k: "E" }, { l: "Offset", c: "OFFSET", k: "O" }, { l: "Trim", c: "TRIM", k: "TR" }, { l: "Extend", c: "EXTEND", k: "EX" }, { l: "Break", c: "BREAK", k: "BR" }, { l: "Break at Point", c: "BREAKATPOINT" }, { l: "Join", c: "JOIN", k: "J" }, "-",
    { l: "Fillet", c: "FILLET", k: "F" }, { l: "Chamfer", c: "CHAMFER", k: "CHA" }, { l: "Array", c: "ARRAY", k: "AR" }, { l: "Explode", c: "EXPLODE", k: "X" }, { l: "Polyline Edit", c: "PEDIT", k: "PE" }, { l: "Reverse", c: "REVERSE" }, { l: "Text Edit", c: "TEXTEDIT", k: "ED" }, { l: "Table Cell Edit", c: "TABLEDIT" }, { l: "Draw Order", c: "DRAWORDER", k: "DR" }, { l: "Match Properties", c: "MATCHPROP", k: "MA" }, "-",
    { l: "3B → Union", c: "UNION" }, { l: "3B → Subtract", c: "SUBTRACT" }, { l: "3B → Intersect", c: "INTERSECT" }, { l: "3B → Kenar Fillet", c: "FILLETEDGE" }, { l: "3B → Kenar Chamfer", c: "CHAMFEREDGE" },
    { l: "3B → Delik", c: "HOLE" }, { l: "3B → Kabuk", c: "SHELL" }, { l: "3B → Desen", c: "PATTERN3D" }, { l: "3B → Taşı", c: "MOVE3D" }, { l: "3B → Döndür", c: "ROTATE3D" }, { l: "3B → Ayna", c: "MIRROR3D" },
  ] },
  { id: "yardim", label: "Yardım", items: [{ l: "Komut Listesi", c: "HELP", k: "F1" }, { l: "Native Sürüm Kaynak Kodu", c: "NATIVE" }, { l: "Hakkında", c: "ABOUT" }] },
];

// Ribbon: tab -> panels -> tools [command, label, icon, big?]
const DRAW = { title: "Çiz", tools: [["LINE", "Line", "Slash", 1], ["PLINE", "Polyline", "Waypoints", 1], ["CIRCLE", "Circle", "Circle", 1], ["ARC", "Arc", "Rainbow", 1], ["RECTANG", "Rectang", "Square"], ["POLYGON", "Polygon", "Hexagon"], ["ELLIPSE", "Ellipse", "Egg"], ["SPLINE", "Spline", "Spline"], ["HATCH", "Hatch", "Hash"], ["BOUNDARY", "Boundary", "SquareDashedBottom"], ["XLINE", "XLine", "MoveDiagonal"], ["RAY", "Ray", "MoveUpRight"], ["POINT", "Point", "Dot"], ["DONUT", "Donut", "CircleDot"], ["REVCLOUD", "Revcloud", "Cloud"]] };
const MODIFY = { title: "Değiştir", tools: [["MOVE", "Move", "Move"], ["ROTATE", "Rotate", "RotateCw"], ["TRIM", "Trim", "Scissors"], ["EXTEND", "Extend", "ArrowRightToLine"], ["COPY", "Copy", "Copy"], ["MIRROR", "Mirror", "FlipHorizontal2"], ["FILLET", "Fillet", "CornerDownRight"], ["CHAMFER", "Chamfer", "TriangleRight"], ["STRETCH", "Stretch", "StretchHorizontal"], ["SCALE", "Scale", "Scaling"], ["ARRAY", "Array", "LayoutGrid"], ["OFFSET", "Offset", "Layers2"], ["ERASE", "Erase", "Eraser"], ["EXPLODE", "Explode", "Bomb"], ["JOIN", "Join", "Link"], ["BREAK", "Break", "Unlink"], ["BREAKATPOINT", "Break@Pt", "SplitSquareHorizontal"], ["LENGTHEN", "Lengthen", "MoveHorizontal"], ["ALIGN", "Align", "AlignHorizontalJustifyStart"], ["PEDIT", "Pedit", "PenLine"], ["DRAWORDER", "Draworder", "ArrowUpDown"]] };
const ANNOT = { title: "Açıklama", tools: [["MTEXT", "Text", "Type", 1], ["DIMLINEAR", "Dimension", "Ruler", 1], ["DIMALIGNED", "Aligned", "MoveDiagonal2"], ["LEADER", "Multileader", "MessageSquareText"], ["TABLE", "Table", "Table"]] };
export const RIBBON = {
  giris: { label: "Giriş", panels: [
    DRAW, MODIFY, ANNOT,
    { title: "Katmanlar", layers: true, tools: [["LAYER", "Katman Özellikleri", "Layers", 1], ["LAYMCH", "Layer Match", "Replace"], ["LAYMCUR", "Make Current", "CheckSquare"], ["LAYDEL", "Layer Delete", "Trash2"], ["LAYISO", "Isolate", "Focus"], ["LAYUNISO", "Unisolate", "ScanEye"], ["LAYOFF", "Off", "LightbulbOff"], ["LAYON", "All On", "Lightbulb"], ["LAYLCK", "Lock", "Lock"], ["LAYULK", "Unlock", "LockOpen"]] },
    { title: "Blok", tools: [["INSERT", "Insert Block", "PackagePlus", 1], ["BLOCK", "Create", "Package", 1]] },
    { title: "Özellikler", props: true, tools: [["MATCHPROP", "Copy Entity Formatting", "Paintbrush", 1]] },
    { title: "Gruplar", tools: [["GROUP", "Group", "Group", 1], ["UNGROUP", "Ungroup", "Ungroup"]] },
    { title: "Araçlar", tools: [["DIST", "Measure", "Ruler", 1], ["AREA", "Area", "SquareDashed"], ["ID", "ID Point", "Crosshair"], ["LIST", "List", "List"]] },
    { title: "Pano", tools: [["PASTECLIP", "Paste", "ClipboardPaste", 1], ["CUTCLIP", "Cut", "Scissors"], ["COPYCLIP", "Copy Clip", "ClipboardCopy"], ["COPYBASE", "Copy Base", "Clipboard"]] },
  ] },
  ekle: { label: "Ekle", panels: [
    { title: "Blok", tools: [["INSERT", "Insert", "PackagePlus", 1], ["BLOCK", "Create Block", "Package", 1], ["BURST", "Burst", "Bomb"], ["EXPLODE", "Explode", "Bomb"]] },
    { title: "İçe Aktar", tools: [["IMPORT", "Dosya İçe Aktar", "FileInput", 1], ["OPEN", "Proje Aç", "FolderOpen", 1], ["PROJECTS", "Projelerim", "Cloud", 1]] },
    { title: "Dışa Aktar", tools: [["EXPORTDXF", "DXF", "FileCode2", 1], ["EXPORTSVG", "SVG", "FileImage", 1], ["EXPORTSTEP", "STEP (.stp)", "PackageCheck", 1]] },
    { title: "Kaydet", tools: [["QSAVE", "Kaydet", "Save", 1], ["SAVEAS", ".ocad İndir", "Download", 1]] },
  ] },
  olculendirme: { label: "Ölçülendirme", panels: [
    { title: "Metin", tools: [["MTEXT", "Multiline", "Type", 1], ["TEXT", "Single Line", "Text"], ["TEXTEDIT", "Edit Text", "PencilLine"], ["FIND", "Find/Replace", "Search"], ["SCALETEXT", "Scale Text", "ALargeSmall"], ["JUSTIFYTEXT", "Justify", "AlignCenter"], ["TEXTSTYLE", "Text Style", "CaseSensitive"]] },
    { title: "Ölçüler", tools: [["DIM", "Dimension", "Ruler", 1], ["DIMLINEAR", "Linear", "Ruler"], ["DIMALIGNED", "Aligned", "MoveDiagonal2"], ["DIMANGULAR", "Angular", "Triangle"], ["DIMARC", "Arc Length", "Rainbow"], ["DIMRADIUS", "Radius", "Radius"], ["DIMDIAMETER", "Diameter", "Diameter"], ["DIMJOGGED", "Jogged", "Zap"], ["DIMORDINATE", "Ordinate", "Locate"], ["QDIM", "Quick Dim", "Sparkles", 1], ["DIMCONTINUE", "Continue", "ChevronsRight"], ["DIMBASELINE", "Baseline", "AlignStartVertical"], ["DIMSPACE", "Adjust Space", "SeparatorHorizontal"], ["DIMTEDIT", "Text Position", "Move"], ["DIMINSPECT", "Inspect", "ScanSearch"], ["DIMOVERRIDE", "Precision", "Hash"], ["DIMUPDATE", "Update", "RefreshCw"], ["DIMSTYLE", "Dim Style", "Settings2"]] },
    { title: "Teknik Resim (ISO)", tools: [["DIMTOL", "Tolerans", "Diff", 1], ["TOLERANCE", "Geometrik", "Frame", 1], ["DATUM", "Referans", "Triangle"], ["ROUGHNESS", "Yüzey", "Check"], ["WELD", "Kaynak", "Flame"], ["EDGE", "Kenar", "CornerDownRight"], ["THREAD", "Diş", "CircleDashed"], ["BALLOON", "Balon", "CircleDot"], ["PARTSLIST", "Parça Listesi", "Table"], ["SECTIONMARK", "Kesit Çizgisi", "Scissors"], ["BREAKLINE", "Kırılma", "Activity"], ["FITS", "Geçme", "Calculator"]] },
    { title: "Görünüşler", tools: [["VIEWBASE", "3B'den Görünüş", "Box", 1], ["SECTIONVIEW", "Kesit", "Scissors"], ["DETAILVIEW", "Detay", "ZoomIn"], ["VIEWUPDATE", "Güncelle", "RefreshCw"]] },
    { title: "Merkez", tools: [["DIMCENTER", "Center Mark", "Crosshair", 1], ["CENTERLINE", "Centerline", "SeparatorVertical", 1]] },
    { title: "Kılavuzlar", tools: [["LEADER", "Multileader", "MessageSquareText", 1], ["MLEADERALIGN", "Align", "AlignHorizontalJustifyEnd"], ["MLEADERCOLLECT", "Collect", "Combine"]] },
    { title: "Tablolar", tools: [["TABLE", "Table", "Table", 1], ["TABLEDIT", "Edit Cell", "TableProperties"], ["DATAEXTRACTION", "Extract Data", "DatabaseZap"]] },
    { title: "İşaretleme", tools: [["REVCLOUD", "Revision Cloud", "Cloud", 1], ["WIPEOUT", "Wipeout", "Square"], ["HATCH", "Hatch", "Hash"]] },
    { title: "Sorgula", tools: [["DIST", "Distance", "Ruler"], ["AREA", "Area", "SquareDashed"], ["MEASUREANGLE", "Angle", "Triangle"], ["ID", "ID Point", "Crosshair"], ["LIST", "List", "List"], ["DIVIDE", "Divide", "Ellipsis"], ["MEASURE", "Measure", "Ruler"], ["HELP", "Komutlar", "CircleHelp"]] },
  ] },
  gorunum: { label: "Görünüm", panels: [
    { title: "Gezinme", tools: [["ZE", "Extents", "Maximize", 1], ["ZOOM", "Window", "ZoomIn"], ["ZOOMIN", "Zoom In", "Plus"], ["ZOOMOUT", "Zoom Out", "Minus"], ["PAN", "Pan", "Hand"], ["REGEN", "Regen", "RefreshCw"]] },
    { title: "Görünüm Alanları", tools: [["VPORTS", "Viewports", "Columns2", 1]] },
    { title: "Uzay", tools: [["MODELSPACE", "Model", "Square", 1], ["LAYOUT", "Layout", "FileText", 1]] },
    { title: "Gösterim", tools: [["LWDISPLAY", "Lineweight", "Minus"], ["GRID", "Grid", "Grid3x3"], ["ORTHO", "Ortho", "Plus"]] },
  ] },
  yonet: { label: "Yönet", panels: [
    { title: "Temizle", tools: [["PURGE", "Purge", "Trash", 1], ["OVERKILL", "Overkill", "CopyX", 1]] },
    { title: "Katmanlar", tools: [["LAYER", "Layer Manager", "Layers", 1], ["LAYMRG", "Layer Merge", "Merge"], ["LAYDEL", "Layer Delete", "Trash2"], ["LAYISO", "Isolate", "Focus"], ["LAYUNISO", "Unisolate", "ScanEye"]] },
    { title: "Seçim", tools: [["SELECTALL", "Select All", "MousePointerSquareDashed", 1], ["SELECTSIMILAR", "Select Similar", "MousePointer2"]] },
  ] },
  cikti: { label: "Çıktı", panels: [
    { title: "Çizdir", tools: [["PLOT", "Sayfa ve Çizdir", "Printer", 1], ["EXPORTPDF", "PDF", "FileText", 1], ["EXPORTPNG", "PNG", "Image", 1], ["LAYOUT", "Pafta Önizleme", "FileText", 1]] },
    { title: "Dışa Aktar", tools: [["EXPORTDXF", "DXF", "FileCode2", 1], ["EXPORTSVG", "SVG", "FileImage", 1]] },
  ] },
  express: { label: "Express Tools", panels: [
    { title: "Bloklar", tools: [["BURST", "Burst", "Bomb", 1]] },
    { title: "Değiştir", tools: [["OVERKILL", "Overkill", "CopyX", 1], ["REVERSE", "Reverse", "ArrowLeftRight"], ["BREAKATPOINT", "Break@Pt", "SplitSquareHorizontal"]] },
    { title: "Katmanlar", tools: [["LAYMRG", "Layer Merge", "Merge", 1], ["LAYMCH", "Layer Match", "Replace"]] },
    { title: "Metin", tools: [["TEXTEDIT", "Text Edit", "PencilLine", 1]] },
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

export const PALETTE_2D = [["LINE", "Line (L)", "Slash"], ["PLINE", "Polyline (PL)", "Waypoints"], ["XLINE", "XLine (XL)", "MoveDiagonal"], ["POLYGON", "Polygon (POL)", "Hexagon"], ["RECTANG", "Rectangle (REC)", "Square"], ["ARC", "Arc (A)", "Rainbow"], ["CIRCLE", "Circle (C)", "Circle"], ["REVCLOUD", "Revcloud", "Cloud"], ["SPLINE", "Spline (SPL)", "Spline"], ["ELLIPSE", "Ellipse (EL)", "Egg"], ["INSERT", "Insert Block (I)", "PackagePlus"], ["BLOCK", "Make Block (B)", "Package"], ["POINT", "Point (PO)", "Dot"], ["HATCH", "Hatch (H)", "Hash"], ["BOUNDARY", "Boundary (BO)", "SquareDashedBottom"], ["TABLE", "Table (TB)", "Table"], ["MTEXT", "Multiline Text (T)", "Type"], "-", ["ZE", "Zoom Extents", "Maximize"], ["ZOOMIN", "Zoom In", "ZoomIn"], ["ZOOMOUT", "Zoom Out", "ZoomOut"]];
export const PALETTE_MODIFY = [["ERASE", "Erase (E)", "Eraser"], ["COPY", "Copy (CO)", "Copy"], ["MIRROR", "Mirror (MI)", "FlipHorizontal2"], ["OFFSET", "Offset (O)", "Layers2"], ["ARRAY", "Array (AR)", "LayoutGrid"], ["MOVE", "Move (M)", "Move"], ["ROTATE", "Rotate (RO)", "RotateCw"], ["SCALE", "Scale (SC)", "Scaling"], ["STRETCH", "Stretch (S)", "StretchHorizontal"], ["LENGTHEN", "Lengthen (LEN)", "MoveHorizontal"], ["TRIM", "Trim (TR)", "Scissors"], ["EXTEND", "Extend (EX)", "ArrowRightToLine"], ["BREAKATPOINT", "Break at Point", "SplitSquareHorizontal"], ["BREAK", "Break (BR)", "Unlink"], ["JOIN", "Join (J)", "Link"], ["CHAMFER", "Chamfer (CHA)", "TriangleRight"], ["FILLET", "Fillet (F)", "CornerDownRight"], ["EXPLODE", "Explode (X)", "Bomb"], "-", ["DIMLINEAR", "Linear Dim", "Ruler"], ["DIMRADIUS", "Radius Dim", "Radius"], ["MATCHPROP", "Match Properties (MA)", "Paintbrush"]];
export const PALETTE_3D = [["BOX", "Kutu", "Box"], ["CYLINDER", "Silindir", "Cylinder"], ["SPHERE", "Küre", "Globe"], ["EXTRUDE", "Extrude", "ArrowUpFromLine"], ["REVOLVE", "Revolve", "Rotate3d"], "-", ["UNION", "Union", "SquaresUnite"], ["SUBTRACT", "Subtract", "SquaresSubtract"], ["FILLETEDGE", "Fillet", "CornerDownRight"], ["HOLE", "Delik", "CircleDot"], "-", ["EXPORTSTEP", "STEP Dışa Aktar", "PackageCheck"]];
