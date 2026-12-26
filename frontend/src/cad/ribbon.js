// The ribbon: tab -> panels -> tools. A tool is [command, label, icon, big, list]. With a list, an arrow beside the button opens the related
// tools as a menu; a tool without a command only opens its list. "RECTANG F" runs a command and answers its first question with F.

// ---------- lists used on several tabs ----------
const ARCS = [["ARC", "3 Nokta", "Rainbow"], ["ARC M", "Merkez, Başlangıç, Bitiş", "Rainbow"], "-", ["DONUT", "Donut", "CircleDot"], ["REVCLOUD", "Revcloud", "Cloud"]];
const CIRCLES = [["CIRCLE", "Merkez, Yarıçap", "Circle"], ["CIRCLE 2P", "2 Nokta", "CircleDashed"], ["CIRCLE 3P", "3 Nokta", "CircleDot"], ["CIRCLE T", "Teğet, Teğet, Yarıçap", "Circle"], ["CIRCLE TT", "3 Teğet", "Circle"]];
const RECTS = [["RECTANG", "Rectang", "Square"], ["RECTANG F", "Köşesi Kavisli", "SquareRoundCorner"], ["RECTANG C", "Köşesi Pahlı", "Octagon"], ["POLYGON", "Polygon", "Hexagon"]];
const ELLIPSES = [["ELLIPSE", "Merkezden", "Egg"], ["ELLIPSE E", "Eksen Uçlarından", "Egg"], ["ELLIPSE A", "Elips Yayı", "Egg"]];
const FILLETS = [["FILLET", "Fillet", "CornerDownRight"], ["CHAMFER", "Chamfer", "TriangleRight"], ["BLEND", "Blend", "Spline"]];
const DIMS = [["DIMLINEAR", "Linear", "Ruler"], ["DIMALIGNED", "Aligned", "MoveDiagonal2"], ["DIMANGULAR", "Angular", "Triangle"], ["DIMCHAMFER", "Chamfer (1×45°)", "TriangleRight"], ["DIMARC", "Arc Length", "Rainbow"], "-", ["DIMRADIUS", "Radius", "Radius"], ["DIMDIAMETER", "Diameter", "Diameter"], ["DIMJOGGED", "Jogged", "Zap"], ["DIMORDINATE", "Ordinate", "Locate"]];
const SMART = [["DIM", "Akıllı Ölçü", "Sparkles"], "-", ...DIMS];
const PLANES = [["PLANE", "Düzlem (seçime göre)", "SquareDashed"], "-", ["PLANEANGLE", "Kenar Etrafında Açılı", "TriangleRight"], ["PLANEOFFSET", "Belirli Uzaklıkta", "Layers2"], ["PLANE3P", "Üç Noktadan", "Waypoints"], ["PLANEPARALLEL", "Noktadan Paralel", "Layers"], ["PLANENORMAL", "Eğriye Dik", "Spline"], ["PLANETANGENT", "Silindire Teğet", "CircleDot"], ["PLANEMID", "İki Yüzün Ortası", "AlignCenterHorizontal"], "-", ["SKETCHANGLE", "Açılı Düzlemde Taslak", "PencilRuler"], ["SHOWPLANES", "Göster / Gizle", "Eye"]];
const PLANETOOL = ["PLANE", "Düzlem", "SquareDashed", 1, PLANES];
const REFGEO = ["", "Referans Geometrisi", "Axis3d", 1, [["PLANE", "Düzlem", "SquareDashed"], ["PLANEANGLE", "Açılı Düzlem", "TriangleRight"], ["REFAXIS", "Eksen", "MoveVertical"], ["CSYS", "Koordinat Sistemi", "Axis3d"], ["REFPOINT", "Nokta", "Dot"], ["CENTEROFMASS", "Kütle Merkezi", "Weight"], ["BOUNDINGBOX", "Sınırlandırıcı Kutu", "Box"], ["MATEREFERENCE", "Montaj İlişkisi Referansı", "Link2"], "-", ["SHOWPLANES", "Göster / Gizle", "Eye"]]];
const CURVES = ["", "Eğriler", "Spline", 1, [["SPLITLINE", "Ayrım Çizgisi", "SplitSquareHorizontal"], "-", ["PROJECTCURVE", "Eğri Yansıt", "Spline"], ["COMPOSITECURVE", "Kompozit Eğri", "Link"], ["CURVEXYZ", "XYZ Noktaları Boyunca Eğri", "Waypoints"], ["CURVEREFPOINTS", "Referans Noktaları Boyunca Eğri", "Waypoints"], ["HELIX", "Helis", "Tornado"], ["SPIRAL", "Spiral", "LifeBuoy"], "-", ["PATH3D", "3B Çizgi", "Waypoints"]]];
const PATTERNS = [["LINEARPATTERN", "Doğrusal Çoğaltma", "Grid2x2"], ["CIRCULARPATTERN", "Dairesel Çoğaltma", "RotateCw"], ["MIRRORFEATURE", "Aynalama", "FlipHorizontal2"], ["CURVEPATTERN", "Eğri ile Çoğaltma", "Waypoints"], ["POINTPATTERN", "Çizim ile Çoğaltma", "Grip"], ["TABLEPATTERN", "Tablo ile Çoğaltma", "Table"], ["FILLPATTERN", "Doldurarak Çoğaltma", "Hexagon"], ["VARIABLEPATTERN", "Değişken Çoğaltma", "TableProperties"]];
const HOLES = [["HOLE", "Delik Sihirbazı", "CircleDot"], ["ADVANCEDHOLE", "Gelişmiş Delik", "CircleDashed"], ["THREAD3D", "Diş", "Tornado"], ["STUD", "Saplama Sihirbazı", "Bolt"]];
const ROUNDS = [["FILLETEDGE", "Radyus", "CornerDownRight"], ["CHAMFEREDGE", "Pah", "TriangleRight"]];
const SKETCHES = [["SKETCH3D", "Taslak", "PencilRuler"], ["SKETCHANGLE", "Açılı Düzlemde Taslak", "TriangleRight"], ["SKETCHEDIT", "Taslağı Düzenle", "PencilLine"], ["PATH3D", "3B Çizgi", "Waypoints"]];
const SHOW = [["VSEDGES", "Kenarlı", "BoxSelect"], ["VSSHADED", "Gölgeli", "Sun"], ["VSREAL", "Gerçekçi", "Aperture"], ["VSWIRE", "Tel Kafes", "Grid3x3"]];
const LOOKS = [["ISO", "İzometrik", "Axis3d"], ["-VIEWFRONT", "Ön", "Square"], ["-VIEWTOP", "Üst", "Square"], ["-VIEWRIGHT", "Sağ", "Square"], ["-VIEWLEFT", "Sol", "Square"]];
const SOLIDS = [["BOX", "Kutu", "Box"], ["CYLINDER", "Silindir", "Cylinder"], ["SPHERE", "Küre", "Globe"], ["CONE", "Koni", "Cone"], ["TORUS", "Torus", "Donut"], ["WEDGE", "Kama", "Triangle"]];
const JOINS = [["UNION", "Birleştir", "SquaresUnite"], ["SUBTRACT", "Çıkar", "SquaresSubtract"], ["INTERSECT", "Kesiştir", "SquaresIntersect"], ["INTERSECTREGIONS", "Kesişme (bölge seçerek)", "SquaresIntersect"]];
const MOVES = [["MOVE3D", "Taşı", "Move3d"], ["ROTATE3D", "Döndür", "Rotate3d"], ["MIRROR3D", "Aynala", "FlipHorizontal2"], ["COPYBODY", "Kopyala", "Copy"], ["SCALEBODY", "Ölçekle", "Scaling"]];
const FACES = [["MOVEFACE", "İt / Çek", "MoveUp"], ["DELETEFACE", "Yüzü Sil", "Eraser"], ["REPLACEFACE", "Yüzü Değiştir", "Replace"], ["SPLITFACE", "Yüzü Böl", "SquareSplitVertical"]];
const MAKESURF = [["SURFEXTRUDE", "Uzat", "ArrowUpFromLine"], ["SURFREVOLVE", "Döndür", "Rotate3d"], ["SURFSWEEP", "Süpür", "Spline"], ["SURFLOFT", "Loft", "Combine"], ["BOUNDARYSURF", "Sınır", "Blend"], "-", ["SURFPLANAR", "Düzlemsel Yüzey", "Square"], ["SURFPATCH", "Yama", "Bandage"], ["SURFOFFSET", "Ötele", "Layers2"], ["SURFRULED", "Cetvel", "FoldVertical"], ["MIDSURFACE", "Orta Yüzey", "AlignCenterHorizontal"]];
const MOLDCHECK = [["DRAFTANALYSIS", "Eğim", "TriangleRight"], ["UNDERCUTANALYSIS", "Ters Açı", "CornerDownLeft"], ["THICKNESSANALYSIS", "Et Kalınlığı", "Layers"]];
const EXPORT2D = [["EXPORTDWG", "DWG", "FileCheck2"], ["EXPORTDXF", "DXF", "FileCode2"], ["EXPORTSVG", "SVG", "FileImage"], ["EXPORTPDF", "PDF", "FileText"], ["EXPORTPNG", "PNG", "Image"]];
const LIVE = ["INSTANT3D", "Anında3B", "MoveVertical", 1];
const measure = (big) => ["MEASURE3D", "Ölç", "Ruler", big, [["MEASURE3D", "Ölç", "Ruler"], ["MASSPROP", "Kütle ve Hacim", "Scale3d"], ["SECTION3D", "Kesit Görünüşü", "SquareSplitHorizontal"]]];

const DRAW = { title: "Çiz", tools: [
  ["LINE", "Line", "Slash", 1, [["LINE", "Line", "Slash"], ["XLINE", "XLine", "MoveDiagonal"], ["XLINE H", "XLine Yatay", "Minus"], ["XLINE V", "XLine Dikey", "SeparatorVertical"], ["RAY", "Ray", "MoveUpRight"], ["MLINE", "Multiline", "Equal"]]],
  ["PLINE", "Polyline", "Waypoints", 1], ["CIRCLE", "Circle", "Circle", 1, CIRCLES], ["ARC", "Arc", "Rainbow", 1, ARCS],
  ["RECTANG", "Rectang", "Square", 0, RECTS], ["ELLIPSE", "Ellipse", "Egg", 0, ELLIPSES], ["HATCH", "Hatch", "Hash", 0, [["HATCH", "Hatch", "Hash"], ["GRADIENT", "Gradient", "Blend"], ["BOUNDARY", "Boundary", "SquareDashedBottom"], ["REGION", "Region", "Square"]]],
  ["SPLINE", "Spline", "Spline", 0, [["SPLINE", "Spline", "Spline"], ["BLEND", "Blend", "Spline"], ["SKETCH", "Freehand", "PenLine"]]], ["POINT", "Point", "Dot", 0, [["POINT", "Point", "Dot"], ["DIVIDE", "Divide", "SplitSquareHorizontal"], ["MEASURE", "Measure", "Ruler"]]],
] };
const MODIFY = { title: "Değiştir", tools: [
  ["MOVE", "Move", "Move"], ["ROTATE", "Rotate", "RotateCw"], ["TRIM", "Trim", "Scissors", 0, [["TRIM", "Trim", "Scissors"], ["EXTEND", "Extend", "ArrowRightToLine"], ["LENGTHEN", "Lengthen", "MoveHorizontal"]]],
  ["COPY", "Copy", "Copy"], ["MIRROR", "Mirror", "FlipHorizontal2"], ["FILLET", "Fillet", "CornerDownRight", 0, FILLETS],
  ["STRETCH", "Stretch", "StretchHorizontal"], ["SCALE", "Scale", "Scaling"], ["ARRAY", "Array", "LayoutGrid"],
  ["ERASE", "Erase", "Eraser"], ["OFFSET", "Offset", "Layers2"], ["BREAK", "Break", "Unlink", 0, [["BREAK", "Break", "Unlink"], ["BREAKATPOINT", "Break@Pt", "SplitSquareHorizontal"], ["JOIN", "Join", "Link"], ["EXPLODE", "Explode", "Bomb"]]],
  ["", "Düzenle", "PenLine", 0, [["PEDIT", "Pedit", "PenLine"], ["SPLINEDIT", "Edit Spline", "Spline"], ["HATCHEDIT", "Edit Hatch", "Hash"], ["ALIGN", "Align", "AlignHorizontalJustifyStart"], ["REVERSE", "Reverse", "ArrowLeftRight"], ["DRAWORDER", "Draworder", "ArrowUpDown"]]],
] };
const LAYERS = [["LAYMCH", "Layer Match", "Replace"], ["LAYMCUR", "Make Current", "CheckSquare"], ["COPYTOLAYER", "Copy to Layer", "Copy"], "-", ["LAYISO", "Isolate", "Focus"], ["LAYUNISO", "Unisolate", "ScanEye"], ["LAYWALK", "Walk", "Footprints"], "-", ["LAYOFF", "Off", "LightbulbOff"], ["LAYON", "All On", "Lightbulb"], ["LAYFRZ", "Freeze", "Snowflake"], ["LAYTHW", "Thaw", "Sun"], ["LAYLCK", "Lock", "Lock"], ["LAYULK", "Unlock", "LockOpen"], "-", ["LAYMRG", "Layer Merge", "Merge"], ["LAYDEL", "Layer Delete", "Trash2"], ["LAYERSTATE", "States", "Bookmark"]];
const BLOCKS = [["BLOCK", "Create", "Package"], ["BEDIT", "Edit", "PackageOpen"], ["BPARAMETER", "Dynamic", "Zap"], ["WBLOCK", "Write Block", "FileOutput"], ["INSERTFILE", "From File", "FileInput"], ["BURST", "Burst", "Bomb"], ["EXPLODE", "Explode", "Bomb"]];
const ATTRS = [["ATTDEF", "Attribute", "Tag"], ["EATTEDIT", "Edit Attr", "Tags"]];
const TOLS = [["DIMTOL", "Boyut Toleransı", "Diff"], ["TOLERANCE", "Geometrik", "Frame"], ["DATUM", "Referans", "Triangle"], "-", ["FITS", "Geçme", "Calculator"]];
const SYMBOLS = [["ROUGHNESS", "Yüzey", "Check"], ["WELD", "Kaynak", "Flame"], ["EDGE", "Kenar", "CornerDownRight"], ["THREAD", "Diş", "CircleDashed"]];
const CENTERS = [["DIMCENTER", "Merkez İşareti", "Crosshair"], ["CENTERLINE", "Merkez Çizgisi", "SeparatorVertical"]];
const CONS = [["GCCOINCIDENT", "Çakışık", "Dot"], ["GCCOLLINEAR", "Hizalı", "Slash"], ["GCCONCENTRIC", "Eş Merkezli", "CircleDot"], ["GCFIX", "Sabit", "Anchor"], ["GCPARALLEL", "Paralel", "Pause"], ["GCPERPENDICULAR", "Dik", "CornerDownLeft"], ["GCHORIZONTAL", "Yatay", "Minus"], ["GCVERTICAL", "Düşey", "SeparatorVertical"], ["GCTANGENT", "Teğet", "Rainbow"], ["GCSMOOTH", "Yumuşak", "Spline"], ["GCSYMMETRIC", "Simetrik", "FlipHorizontal2"], ["GCREGULAR", "Düzgün Çokgen", "Hexagon"], ["GCEQUAL", "Eşit", "Equal"]];

export const RIBBON = {
  giris: { label: "Giriş", panels: [
    DRAW, MODIFY,
    { title: "Açıklama", tools: [["MTEXT", "Text", "Type", 1, [["MTEXT", "Multiline", "Type"], ["TEXT", "Single Line", "Text"], ["ARCTEXT", "Arc Text", "Rainbow"], ["TEXTEDIT", "Edit Text", "PencilLine"]]], ["DIMLINEAR", "Dimension", "Ruler", 1, SMART], ["LEADER", "Multileader", "MessageSquareText"], ["TABLE", "Table", "Table"]] },
    { title: "Katmanlar", layers: true, tools: [["LAYER", "Katman Özellikleri", "Layers", 1], ["", "Katman Araçları", "Layers2", 0, LAYERS]] },
    { title: "Blok", tools: [["INSERT", "Insert Block", "PackagePlus", 1, [["INSERT", "Insert Block", "PackagePlus"], ...BLOCKS, "-", ...ATTRS]]] },
    { title: "Özellikler", props: true, tools: [["MATCHPROP", "Biçim Kopyala", "Paintbrush", 1]] },
    { title: "Araçlar", tools: [["DIST", "Measure", "Ruler", 1, [["DIST", "Mesafe", "Ruler"], ["AREA", "Area", "SquareDashed"], ["ID", "ID Point", "Crosshair"], ["LIST", "List", "List"]]], ["GROUP", "Group", "Group", 1, [["GROUP", "Group", "Group"], ["UNGROUP", "Ungroup", "Ungroup"]]], ["PASTECLIP", "Paste", "ClipboardPaste", 1, [["PASTECLIP", "Paste", "ClipboardPaste"], ["CUTCLIP", "Cut", "Scissors"], ["COPYCLIP", "Copy Clip", "ClipboardCopy"], ["COPYBASE", "Copy Base", "Clipboard"], ["PASTEORIG", "Aynı Yere Yapıştır", "Clipboard"], ["PASTEBLOCK", "Blok Olarak Yapıştır", "Package"]]]] },
  ] },
  ekle: { label: "Ekle", panels: [
    { title: "Blok", tools: [["INSERT", "Insert", "PackagePlus", 1], ["BLOCK", "Create Block", "Package", 1, BLOCKS], ["ATTDEF", "Attribute", "Tag", 1, ATTRS]] },
    { title: "Referans", tools: [["XREF", "XRef", "Link", 1, [["XREF", "XRef", "Link"], ["XCLIP", "Clip", "Crop"], ["NCOPY", "Copy Nested", "Copy"]]], ["IMAGEATTACH", "Image", "Image", 1, [["IMAGEATTACH", "Image", "Image"], ["IMAGERELINK", "Eksik Resimleri Bağla", "Link"]]], ["FIELD", "Field", "Braces"], ["TABLE", "Table", "Table"], ["TABLEIMPORT", "CSV Tablo", "Table"]] },
    { title: "İçe Aktar", tools: [["IMPORT", "Dosya İçe Aktar", "FileInput", 1], ["OPEN", "Proje Aç", "FolderOpen", 1, [["OPEN", "Proje Aç", "FolderOpen"], ["PROJECTS", "Projelerim", "Cloud"]]]] },
    { title: "Kaydet ve Dışa Aktar", tools: [["QSAVE", "Kaydet", "Save", 1, [["QSAVE", "Kaydet", "Save"], ["SAVEAS", ".cadrun İndir", "Download"]]], ["EXPORT", "Farklı Biçimde", "FileOutput", 1, [["EXPORT", "Biçim Seçerek Kaydet", "FileOutput"], "-", ...EXPORT2D, "-", ["EXPORTSTEP", "STEP (.stp)", "PackageCheck"], ["EXPORTSTL", "STL", "Printer"], ["EXPORTIGES", "IGES", "Package"]]]] },
  ] },
  olculendirme: { label: "Ölçülendirme", panels: [
    { title: "Metin", tools: [["MTEXT", "Multiline", "Type", 1, [["MTEXT", "Multiline", "Type"], ["TEXT", "Single Line", "Text"], ["ARCTEXT", "Arc Text", "Rainbow"]]], ["TEXTEDIT", "Edit Text", "PencilLine", 0, [["TEXTEDIT", "Edit Text", "PencilLine"], ["SCALETEXT", "Scale Text", "ALargeSmall"], ["JUSTIFYTEXT", "Justify", "AlignCenter"], ["TCASE", "Case", "CaseUpper"]]], ["FIND", "Find/Replace", "Search"], ["STYLE", "Text Style", "CaseSensitive"]] },
    { title: "Ölçüler", tools: [["DIM", "Dimension", "Ruler", 1, SMART], ["DIMVALUE", "Değeri Değiştir", "PencilRuler", 1], ["QDIM", "Quick Dim", "Sparkles", 1, [["QDIM", "Quick Dim", "Sparkles"], ["DIMCONTINUE", "Continue", "ChevronsRight"], ["DIMBASELINE", "Baseline", "AlignStartVertical"]]], ["", "Ölçüyü Düzenle", "SeparatorHorizontal", 0, [["DIMSPACE", "Adjust Space", "SeparatorHorizontal"], ["DIMBREAK", "Dim Break", "Unlink"], ["DIMTEDIT", "Text Position", "Move"], ["DIMEDIT", "Eğik, Metin", "PencilLine"], ["DIMINSPECT", "Inspect", "ScanSearch"], ["DIMOVERRIDE", "Precision", "Hash"], ["DIMUPDATE", "Update", "RefreshCw"], ["DIMREASSOCIATE", "Yeniden Bağla", "Link"]]], ["DIMSTYLE", "Dim Style", "Settings2"]] },
    { title: "Teknik Resim (ISO)", tools: [["DIMTOL", "Toleranslar", "Diff", 1, TOLS], ["ROUGHNESS", "Semboller", "Check", 1, SYMBOLS], ["BALLOON", "Balon", "CircleDot", 0, [["BALLOON", "Balon", "CircleDot"], ["PARTSLIST", "Parça Listesi", "Table"]]], ["", "Çizgi İşaretleri", "Scissors", 0, [["SECTIONMARK", "Kesit Çizgisi", "Scissors"], ["BREAKLINE", "Kırılma", "Activity"]]], ["DIMCENTER", "Merkez", "Crosshair", 0, CENTERS]] },
    { title: "Görünüşler", tools: [["VIEWBASE", "3B'den Teknik Resim", "Box", 1, [["VIEWBASE", "3B'den Teknik Resim", "Box"], ["SECTIONVIEW", "Kesit", "Scissors"], ["DETAILVIEW", "Detay", "ZoomIn"], ["VIEWUPDATE", "Güncelle", "RefreshCw"]]]] },
    { title: "Kılavuz ve Tablo", tools: [["LEADER", "Multileader", "MessageSquareText", 1, [["LEADER", "Multileader", "MessageSquareText"], ["MLEADERALIGN", "Align", "AlignHorizontalJustifyEnd"], ["MLEADERCOLLECT", "Collect", "Combine"]]], ["TABLE", "Table", "Table", 1, [["TABLE", "Table", "Table"], ["TABLEDIT", "Edit Cell", "TableProperties"], ["DATAEXTRACTION", "Extract Data", "DatabaseZap"]]]] },
    { title: "İşaretleme", tools: [["REVCLOUD", "Revision Cloud", "Cloud", 1, [["REVCLOUD", "Revision Cloud", "Cloud"], ["WIPEOUT", "Wipeout", "Square"], ["HATCH", "Hatch", "Hash"]]]] },
    { title: "Sorgula", tools: [["DIST", "Distance", "Ruler", 1, [["DIST", "Distance", "Ruler"], ["AREA", "Area", "SquareDashed"], ["MEASUREANGLE", "Angle", "Triangle"], ["ID", "ID Point", "Crosshair"], ["LIST", "List", "List"], "-", ["DIVIDE", "Divide", "Ellipsis"], ["MEASURE", "Measure", "Ruler"]]], ["HELP", "Komutlar", "CircleHelp", 1]] },
  ] },
  teknik: { label: "Teknik Resim", panels: [
    { title: "Pafta", tools: [["VIEWBASE", "Yeni Teknik Resim", "FilePlus2", 1], ["PLOT", "Antet ve Sayfa", "PanelBottom", 1, [["PLOT", "Antet ve Sayfa", "PanelBottom"], ["TITLEBLOCK", "Anteti Düzenle (logo, boyut)", "Table"], ["PUBLISH", "Paftaları Bas", "Printer"], ["SHEETSET", "Pafta Seti", "BookOpen"], "-", ["LAYOUTDELETE", "Paftayı Sil", "Trash2"]]]] },
    { title: "Görünüşler", tools: [["VIEWADD", "Görünüş Ekle", "Box", 1], ["SECTIONVIEW", "Kesit", "Scissors", 1, [["SECTIONVIEW", "Kesit", "Scissors"], ["DETAILVIEW", "Detay", "ZoomIn"], ["BREAKLINE", "Kırılma", "Activity"]]], ["VIEWUPDATE", "Güncelle", "RefreshCw", 1]] },
    { title: "Ölçüler", tools: [["DIM", "Akıllı Ölçü", "Ruler", 1, [["DIM", "Akıllı Ölçü", "Ruler"], ["DIMLINEAR", "Doğrusal", "MoveHorizontal"], ["DIMDIAMETER", "Çap", "Diameter"], ["DIMRADIUS", "Yarıçap", "Radius"], ["DIMANGULAR", "Açı", "Triangle"], ["DIMCHAMFER", "Pah", "TriangleRight"]]], ["DIMCHAMFER", "Pah Ölçüsü", "TriangleRight", 1], ["QDIM", "Hızlı Ölçü", "Sparkles", 1, [["QDIM", "Hızlı Ölçü", "Sparkles"], ["DIMCONTINUE", "Zincir", "ChevronsRight"], ["DIMBASELINE", "Tabandan", "AlignStartVertical"]]], ["DIMCENTER", "Merkez", "Crosshair", 0, CENTERS], ["THREAD", "Diş", "CircleDashed"], ["DIMTEDIT", "Ölçü Yazısı", "AlignCenter"]] },
    { title: "Toleranslar", tools: [["TOLERANCE", "Geometrik Tolerans", "Frame", 1], ["DATUM", "Referans", "Triangle", 1], ["DIMTOL", "Boyut Toleransı", "Diff", 1, [["DIMTOL", "Boyut Toleransı", "Diff"], ["FITS", "Geçme Sorgula", "Calculator"], ["MACHTOL", "Modelden Aktar", "FileOutput"]]]] },
    { title: "Semboller", tools: [["ROUGHNESS", "Yüzey Pürüzlülüğü", "Check", 1, [["ROUGHNESS", "Yüzey Pürüzlülüğü", "Check"], ["WELD", "Kaynak", "Flame"], ["EDGE", "Kenar Durumu", "CornerDownRight"], "-", ["SYMEDIT", "Sembolü Düzenle", "PencilLine"]]], ["WELD", "Kaynak", "Flame", 1]] },
    { title: "Notlar", tools: [["MTEXT", "Not", "Type", 1, [["MTEXT", "Not", "Type"], ["LEADER", "Kılavuzlu Not", "MessageSquareText"]]], ["PARTSLIST", "Parça Listesi", "Table", 1, [["PARTSLIST", "Parça Listesi", "Table"], ["BALLOON", "Balon", "CircleDot"], ["TABLE", "Tablo", "Table"]]]] },
    { title: "Düzenle", tools: [["MOVE", "Taşı", "Move", 1], ["ERASE", "Sil", "Eraser", 1]] },
  ] },
  murekkep: { label: "Çizim Mürekkebi", panels: [
    { title: "Elle Çiz", tools: [["INK", "Mürekkep", "PenTool", 1]] },
    { title: "Düzelt", tools: [["TRIM", "Trim", "Scissors", 1, [["TRIM", "Trim", "Scissors"], ["EXTEND", "Extend", "ArrowRightToLine"], ["FILLET", "Fillet", "CornerDownRight"], ["JOIN", "Join", "Link"]]], ["MOVE", "Move", "Move", 1, [["MOVE", "Move", "Move"], ["ERASE", "Erase", "Eraser"]]]] },
    { title: "Kesinleştir", tools: [["AUTOCONSTRAIN", "Kısıtları Bul", "Wand2", 1], ["DIM", "Ölçü", "Ruler", 1], ["DIMVALUE", "Değeri Değiştir", "PencilRuler", 1]] },
  ] },
  parametrik: { label: "Parametrik", panels: [
    { title: "Geometrik Kısıtlar", tools: [["AUTOCONSTRAIN", "Kendiliğinden Bul", "Wand2", 1], ["", "Konum", "Crosshair", 1, CONS.filter(([c]) => ["GCCOINCIDENT", "GCCOLLINEAR", "GCCONCENTRIC", "GCFIX", "GCSYMMETRIC"].includes(c))], ["", "Yön", "CornerDownLeft", 1, CONS.filter(([c]) => ["GCPARALLEL", "GCPERPENDICULAR", "GCHORIZONTAL", "GCVERTICAL"].includes(c))], ["", "Eğri ve Boy", "Rainbow", 1, CONS.filter(([c]) => ["GCTANGENT", "GCSMOOTH", "GCEQUAL", "GCREGULAR"].includes(c))]] },
    { title: "Değer Tutan Ölçüler", tools: [["DCLINEAR", "Ölçü", "Ruler", 1, [["DCLINEAR", "Doğrusal", "Ruler"], ["DCALIGNED", "Hizalı", "MoveDiagonal2"], ["DCRADIUS", "Yarıçap", "Radius"], ["DCDIAMETER", "Çap", "Diameter"], ["DCANGULAR", "Açı", "Triangle"]]], ["DCCONVERT", "Ölçüyü Dönüştür", "Lock", 1]] },
    { title: "Yönet", tools: [["PARAMETERS", "Parametreler", "Variable", 1], ["CONSTRAINTINFER", "Çizerken Ekle", "Magnet"], ["CONSTRAINTBAR", "İşaretler", "Eye"], ["DELCONSTRAINT", "Kısıtları Sil", "Trash2"]] },
  ] },
  gorunum: { label: "Görünüm", panels: [
    { title: "Gezinme", tools: [["ZE", "Extents", "Maximize", 1, [["ZE", "Extents", "Maximize"], ["ZOOM", "Window", "ZoomIn"], ["ZOOMIN", "Zoom In", "Plus"], ["ZOOMOUT", "Zoom Out", "Minus"], ["ZOOMPREVIOUS", "Previous", "Undo2"]]], ["PAN", "Pan", "Hand"], ["REGEN", "Regen", "RefreshCw"], ["VIEW", "Named Views", "Bookmark"], ["UCS", "UCS", "Axis3d"], ["VPORTS", "Viewports", "Columns2"]] },
    { title: "Pafta", tools: [["MODELSPACE", "Model", "Square", 1], ["LAYOUT", "Layout", "FileText", 1, [["LAYOUT", "Layout", "FileText"], ["LAYOUTNEW", "New Layout", "FilePlus"], ["LAYOUTCOPY", "Paftayı Kopyala", "Copy"], ["LAYOUTRENAME", "Paftayı Adlandır", "PencilLine"], ["LAYOUTDELETE", "Paftayı Sil", "Trash2"]]], ["MVIEW", "Viewport", "PictureInPicture2", 1, [["MVIEW", "Viewport", "PictureInPicture2"], ["VPSCALE", "Vp Scale", "Scaling"], ["VPLOCK", "Vp Lock", "Lock"], ["VPCLIP", "Vp Clip", "Crop"], ["VPLAYER", "Vp Freeze", "Snowflake"], ["CHSPACE", "Change Space", "ArrowLeftRight"]]]] },
    { title: "Nesneler", tools: [["ISOLATEOBJECTS", "Isolate", "Focus", 1, [["ISOLATEOBJECTS", "Isolate", "Focus"], ["HIDEOBJECTS", "Hide", "EyeOff"], ["UNISOLATEOBJECTS", "Show All", "Eye"]]]] },
    { title: "Gösterim", tools: [["GRID", "Grid", "Grid3x3"], ["ORTHO", "Ortho", "Plus"], ["LWDISPLAY", "Lineweight", "Minus"]] },
  ] },
  yonet: { label: "Yönet", panels: [
    { title: "Temizle", tools: [["PURGE", "Purge", "Trash", 1], ["OVERKILL", "Overkill", "CopyX", 1], ["AUDIT", "Audit", "ShieldCheck", 1]] },
    { title: "Stiller", tools: [["DIMSTYLE", "Dim Style", "Ruler", 1], ["STYLE", "Text Style", "CaseSensitive", 1], ["LINETYPE", "Linetype", "Minus", 1, [["LINETYPE", "Linetype", "Minus"], ["LTSCALE", "LT Scale", "Scaling"]]], ["DSETTINGS", "Settings", "Settings2", 1, [["DSETTINGS", "Settings", "Settings2"], ["UNITS", "Units", "Ruler"], ["LIMITS", "Çizim Sınırları", "Square"], ["PTYPE", "Nokta Biçimi", "Dot"]]]] },
    { title: "Katmanlar", tools: [["LAYER", "Layer Manager", "Layers", 1], ["", "Katman Araçları", "Layers2", 1, LAYERS]] },
    { title: "Seçim", tools: [["QSELECT", "Quick Select", "Filter", 1, [["QSELECT", "Quick Select", "Filter"], ["SELECTALL", "Select All", "MousePointerSquareDashed"], ["SELECTSIMILAR", "Select Similar", "MousePointer2"]]]] },
  ] },
  cikti: { label: "Çıktı", panels: [
    { title: "Çizdir", tools: [["PLOT", "Sayfa ve Çizdir", "Printer", 1], ["SHEETSET", "Pafta Seti", "BookOpen", 1, [["SHEETSET", "Pafta Seti", "BookOpen"], ["PUBLISH", "Tüm Paftalar", "Files"], ["LAYOUT", "Pafta", "FileText"]]]] },
    { title: "Dışa Aktar", tools: [["EXPORTPDF", "PDF", "FileText", 1], ["EXPORTDWG", "DWG", "FileCheck2", 1], ["EXPORTDXF", "DXF", "FileCode2", 1], ["", "Resim", "FileImage", 1, [["EXPORTSVG", "SVG", "FileImage"], ["EXPORTPNG", "PNG", "Image"]]], ["EXPORT", "Biçim Seç", "FileOutput", 1]] },
  ] },
  express: { label: "Express Tools", panels: [
    { title: "Bloklar", tools: [["BURST", "Burst", "Bomb", 1, [["BURST", "Burst", "Bomb"], ["NCOPY", "Copy Nested", "Copy"], ["XCLIP", "Clip", "Crop"]]]] },
    { title: "Bölge", tools: [["REGION", "Region", "Square", 1, [["REGION", "Region", "Square"], ["REGIONUNION", "Union", "SquaresUnite"], ["REGIONSUBTRACT", "Subtract", "SquaresSubtract"], ["REGIONINTERSECT", "Intersect", "SquaresIntersect"], "-", ["REGIONPROPS", "Properties", "Sigma"]]]] },
    { title: "Değiştir", tools: [["MOCORO", "Move/Copy/Rotate", "Move3d", 1], ["OVERKILL", "Overkill", "CopyX", 1], ["", "Eğri Araçları", "Spline", 1, [["BLEND", "Blend", "Spline"], ["SPLINEDIT", "Edit Spline", "Spline"], ["REVERSE", "Reverse", "ArrowLeftRight"], ["BREAKATPOINT", "Break@Pt", "SplitSquareHorizontal"]]]] },
    { title: "Katmanlar", tools: [["LAYMRG", "Layer Merge", "Merge", 1, [["LAYMRG", "Layer Merge", "Merge"], ["LAYMCH", "Layer Match", "Replace"], ["COPYTOLAYER", "Copy to Layer", "Copy"]]]] },
    { title: "Metin", tools: [["TEXTEDIT", "Text Edit", "PencilLine", 1, [["TEXTEDIT", "Text Edit", "PencilLine"], ["ARCTEXT", "Arc Text", "Rainbow"], ["TCASE", "Case", "CaseUpper"], ["TCOUNT", "Number", "ListOrdered"], ["TXT2MTXT", "To MText", "Text"]]]] },
  ] },
  taslak: { label: "Taslak", panels: [
    { title: "Taslak", tools: [["SKETCHCLOSE", "Taslağı Bitir", "Check", 1], ["CONVERTEDGES", "Kenar Al", "SquareDashedMousePointer", 1], ["CONSTRUCTION", "Konstrüksiyon", "SeparatorVertical", 1]] },
    { title: "Çizim", tools: [["LINE", "Line", "Slash", 1, [["LINE", "Line", "Slash"], ["PLINE", "Polyline", "Waypoints"], ["INK", "Mürekkep", "PenTool"]]], ["CIRCLE", "Circle", "Circle", 1, CIRCLES], ["RECTANG", "Rectang", "Square", 1, RECTS], ["ARC", "Arc", "Rainbow", 0, ARCS.slice(0, 2)], ["ELLIPSE", "Ellipse", "Egg", 0, ELLIPSES], ["SPLINE", "Spline", "Spline"], ["SLOT", "Kanal", "Pill"], ["POINT", "Point", "Dot"], ["SKETCHTEXT", "Yazı", "Type"]] },
    { title: "Değiştir", tools: [["TRIM", "Trim", "Scissors", 0, [["TRIM", "Trim", "Scissors"], ["EXTEND", "Extend", "ArrowRightToLine"]]], ["FILLET", "Fillet", "CornerDownRight", 0, FILLETS], ["OFFSET", "Offset", "Layers2"], ["MIRROR", "Mirror", "FlipHorizontal2"], ["ARRAY", "Array", "LayoutGrid"], ["MOVE", "Move", "Move", 0, [["MOVE", "Move", "Move"], ["COPY", "Copy", "Copy"], ["ROTATE", "Rotate", "RotateCw"], ["SCALE", "Scale", "Scaling"], ["ERASE", "Erase", "Eraser"]]]] },
    { title: "Ölçü", tools: [["DIM", "Ölçü Ver", "Ruler", 1, [["DIM", "Akıllı Ölçü", "Ruler"], ...DIMS.filter(([c]) => ["DIMLINEAR", "DIMALIGNED", "DIMRADIUS", "DIMDIAMETER", "DIMANGULAR"].includes(c))]], ["PARAMETERS", "Parametreler", "Variable", 1]] },
    { title: "Kısıtlar", tools: [["AUTOCONSTRAIN", "Kendiliğinden Bul", "Wand2", 1], ["", "Kısıt Ekle", "Link2", 1, CONS], ["CONSTRAINTINFER", "Çizerken Ekle", "Magnet"], ["DELCONSTRAINT", "Kısıtları Sil", "Trash2"]] },
    { title: "Katıya Geç", tools: [["EXTRUDE", "Extrude", "ArrowUpFromLine", 1], ["EXTRUDECUT", "Kes", "SquaresSubtract", 1], ["REVOLVE", "Revolve", "Rotate3d", 1, [["REVOLVE", "Revolve", "Rotate3d"], ["REVOLVECUT", "Dönel Kes", "Rotate3d"]]]] },
  ] },
  "3b": { label: "3B Modelleme", d3: 1, panels: [
    { title: "Taslak", tools: [["SKETCH3D", "Taslak", "PencilRuler", 1, SKETCHES], REFGEO, ["PARAMETERS", "Parametreler", "Variable"], ["CONFIGS", "Çeşitler", "TableProperties"]] },
    { title: "Ekle ve Kes", tools: [["EXTRUDE", "Extrude", "ArrowUpFromLine", 1, [["EXTRUDE", "Extrude", "ArrowUpFromLine"], ["REVOLVE", "Revolve", "Rotate3d"], ["SWEEP", "Süpürme", "Spline"], ["LOFT", "Loft", "Combine"], ["BOUNDARYBOSS", "Sınır", "Blend"], "-", ["RIB", "Nervür", "TriangleRight"], ["SPRING", "Yay", "Activity"]]], ["REVOLVE", "Revolve", "Rotate3d", 1], ["EXTRUDECUT", "Kes", "SquaresSubtract", 1, [["EXTRUDECUT", "Kes", "SquaresSubtract"], ["REVOLVECUT", "Dönel Kes", "Rotate3d"], ["SWEEPCUT", "Süpürerek Kes", "Spline"], ["LOFTCUT", "Loft Kes", "Combine"], ["BOUNDARYCUT", "Sınır ile Kes", "Blend"]]], ["HOLE", "Delik", "CircleDot", 1, HOLES]] },
    { title: "Biçim Ver", tools: [["FILLETEDGE", "Fillet", "CornerDownRight", 1, ROUNDS], ["SHELL", "Kabuk", "PackageOpen"], ["DRAFT", "Eğim", "Triangle"], ["HELIX", "Helis", "Tornado"], ["MOVEFACE", "İt / Çek", "MoveUp", 1, FACES]] },
    { title: "Çoğalt", tools: [["LINEARPATTERN", "Çoğalt", "Grid2x2", 1, PATTERNS]] },
    { title: "Gövde", tools: [["BOX", "Hazır Katılar", "Box", 1, SOLIDS], ["UNION", "Birleştir", "SquaresUnite", 1, JOINS], ["MOVE3D", "Taşı", "Move3d", 1, MOVES], ["SPLITBODY", "Böl", "Scissors", 0, [["SPLITBODY", "Böl", "Scissors"], ["DELETEBODY", "Gövde Sil / Tut", "Trash2"]]]] },
    { title: "Görünüm", tools: [["VSEDGES", "Görünüş", "BoxSelect", 1, [...SHOW, "-", ...LOOKS, "-", ["SHOWPLANES", "Düzlemler", "Square"]]], measure(1), LIVE] },
    { title: "Çıktı", tools: [["EXPORTSTEP", "STEP (.stp)", "PackageCheck", 1, [["EXPORTSTEP", "STEP (.stp)", "PackageCheck"], ["EXPORTSTL", "STL", "Printer"], ["EXPORTIGES", "IGES", "Package"], ["EXPORT", "Biçim Seçerek Kaydet", "FileOutput"]]], ["VIEWBASE", "Teknik Resim", "FileText", 1]] },
  ] },
  unsur: { label: "Unsurlar", d3: 1, panels: [
    { title: "Katı Oluştur", tools: [["EXTRUDE", "Ekstrüzyon ile Katı", "ArrowUpFromLine", 1], ["REVOLVE", "Döndürerek Katı", "Rotate3d", 1], ["SWEEP", "Süpürerek Katı Oluşturma", "Spline"], ["LOFT", "Loft ile Katı Oluşturma", "Combine"], ["BOUNDARYBOSS", "Sınır ile Katı Oluşturma", "Blend"]] },
    { title: "Kes", tools: [["EXTRUDECUT", "Ekstrüzyon ile Kes", "SquaresSubtract", 1], ["HOLE", "Delik Sihirbazı", "CircleDot", 1, HOLES], ["REVOLVECUT", "Döndürme ile Kesme", "Rotate3d", 1], ["SWEEPCUT", "Kıvrımlı Kes (Süpürme)", "Spline"], ["LOFTCUT", "Loft ile Kesim", "Combine"], ["BOUNDARYCUT", "Sınır ile Kesme", "Blend"]] },
    { title: "Unsurlar", tools: [["FILLETEDGE", "Radyus", "CornerDownRight", 1, ROUNDS], ["LINEARPATTERN", "Doğrusal Çoğaltma", "Grid2x2", 1, PATTERNS], ["RIB", "Feder", "TriangleRight"], ["DRAFT", "Draft (Eğim)", "Triangle"], ["SHELL", "Kabuk", "PackageOpen"], ["WRAP", "Sar", "ScrollText"], ["INTERSECTREGIONS", "Kesişme", "SquaresIntersect"], ["MIRRORFEATURE", "Aynalama", "FlipHorizontal2"]] },
    { title: "Referans", tools: [PLANETOOL, REFGEO, CURVES] },
    { title: "Düzenle", tools: [LIVE] },
    { title: "Diğer", tools: [["SKETCH3D", "Taslak", "PencilRuler", 1, SKETCHES], ["", "Özel Biçimler", "Egg", 1, [["DOME", "Kubbe", "Egg"], ["FLEX", "Esnet", "Tornado"], ["MOUNTBOSS", "Vida Göbeği", "CircleDot"], ["LIP", "Dudak / Oluk", "PanelTop"], ["SPRING", "Yay", "Activity"]]], ["", "Gövde ve Yüz", "Boxes", 1, [["SPLITBODY", "Böl", "Scissors"], ["DELETEBODY", "Gövde Sil / Tut", "Trash2"], ["SCALEBODY", "Ölçekle", "Scaling"], ...JOINS.slice(0, 3), "-", ...FACES]]] },
  ] },
  yuzey: { label: "Yüzeyler", d3: 1, panels: [
    { title: "Taslak", tools: [["SKETCH3D", "Taslak", "PencilRuler", 1, SKETCHES], PLANETOOL, REFGEO, CURVES] },
    { title: "Yüzey", tools: [["SURFEXTRUDE", "Uzat", "ArrowUpFromLine", 1], ["SURFREVOLVE", "Döndür", "Rotate3d", 1], ["", "Yüzey Oluştur", "Layers2", 1, MAKESURF]] },
    { title: "Yüzeyi İşle", tools: [["SURFTRIM", "Kırp", "Scissors", 1, [["SURFTRIM", "Kırp", "Scissors"], ["SURFEXTEND", "Büyüt", "MoveHorizontal"]]], ["SURFKNIT", "Dik", "Link", 1], ["THICKEN", "Kalınlaştır", "Layers", 1]] },
    { title: "Yüz", tools: [["REPLACEFACE", "Yüzü Değiştir", "Replace", 1, [...FACES, ["SPLITLINE", "Ayırma Çizgisi", "SplitSquareHorizontal"]]]] },
    { title: "Parça", tools: [["CONFIGS", "Çeşitler", "TableProperties", 1, [["CONFIGS", "Çeşitler", "TableProperties"], ["PARAMETERS", "Parametreler", "Variable"]]], measure(1)] },
  ] },
  kalip: { label: "Kalıp Araçları", d3: 1, panels: [
    { title: "Denetle", tools: [["DRAFTANALYSIS", "Kalıp Denetimi", "TriangleRight", 1, MOLDCHECK]] },
    { title: "Parçayı Hazırla", tools: [["DRAFT", "Eğim Ver", "Triangle", 1], ["SCALEBODY", "Çekme Payı", "Scaling", 1], ["SPLITLINE", "Ayırma Çizgisi", "SplitSquareHorizontal", 1], ["FILLETEDGE", "Radyus", "CornerDownRight", 1, ROUNDS]] },
    { title: "Kalıp", tools: [["MOLDSPLIT", "Kalıbı Böl", "Container", 1], ["MOLDCORE", "Maça", "BoxSelect", 1]] },
    { title: "Yüzey", tools: [["SURFRULED", "Ayırma Yüzeyi", "FoldVertical", 1, [["SURFRULED", "Cetvel Yüzey", "FoldVertical"], ["SURFPATCH", "Yama", "Bandage"], ["SURFOFFSET", "Ötele", "Layers2"], "-", ["SURFTRIM", "Kırp", "Scissors"], ["SURFKNIT", "Dik", "Link"]]], PLANETOOL] },
    { title: "Göster", tools: [["MOVE3D", "Taşı", "Move3d", 1], measure(1)] },
  ] },
  mesh: { label: "Mesh Modelleme", d3: 1, panels: [
    { title: "Oluştur", tools: [["IMPORT", "Dosya Aç", "FileInput", 1], ["MESHMAKE", "Gövdeden Mesh", "Boxes", 1]] },
    { title: "Hazırla", tools: [["MESHINFO", "Denetle", "ShieldCheck", 1], ["MESHREPAIR", "Onar", "Bandage", 1], ["MESHREDUCE", "Ağı Değiştir", "ChevronsDownUp", 1, [["MESHREDUCE", "Sadeleştir", "ChevronsDownUp"], ["MESHREFINE", "Sıklaştır", "Grid3x3"], ["MESHSMOOTH", "Yumuşat", "Waves"], ["MESHSCALE", "Ölçekle", "Scaling"]]]] },
    { title: "Biçimlendir", tools: [["MESHCUT", "Kes", "Scissors", 1, [["MESHCUT", "Kes", "Scissors"], ["MESHMERGE", "Birleştir", "Combine"], ["MESHPARTS", "Parçala", "Ungroup"]]], ["MESHTEXTURE", "Doku", "Grip", 1], ["MOVE3D", "Taşı", "Move3d", 1, MOVES.slice(0, 2)]] },
    { title: "Katıya Çevir", tools: [["MESHSECTION", "Kesit Taslağı", "PencilRuler", 1], ["MESHSOLID", "Katıya Çevir", "Box", 1]] },
    { title: "Çıktı", tools: [["EXPORTSTL", "STL", "FileOutput", 1]] },
  ] },
  dogrudan: { label: "Doğrudan Düzenleme", d3: 1, panels: [
    { title: "Yüz", tools: [["MOVEFACE", "İt / Çek", "MoveUp", 1], ["ROUNDSIZE", "Çap Değiştir", "Radius", 1], ["DELETEHOLE", "Sil", "CircleOff", 1, [["DELETEHOLE", "Delik Sil", "CircleOff"], ["DELETEFACE", "Yüz Sil", "Eraser"]]], ["REPLACEFACE", "Yüz Değiştir", "Replace", 1]] },
    { title: "Gövde", tools: [["MOVE3D", "Taşı", "Move3d", 1, MOVES], ["DELETEBODY", "Gövde Sil", "Trash2", 1]] },
    { title: "Birleştir ve Böl", tools: [["UNION", "Birleştir", "Combine", 1, JOINS], ["SPLITBODY", "Böl", "SquareSplitHorizontal", 1, [["SPLITBODY", "Gövdeyi Böl", "SquareSplitHorizontal"], ["SPLITLINE", "Yüzü Böl", "SplitSquareHorizontal"]]]] },
    { title: "Kenar", tools: [["FILLETEDGE", "Fillet", "CornerDownRight", 1, ROUNDS], LIVE] },
  ] },
  mbd: { label: "MBD Ölçüler", d3: 1, panels: [
    { title: "Ölçü", tools: [["PMIAUTO", "Otomatik", "Wand2", 1], ["PMIDIM", "3B Ölçü", "Ruler", 1]] },
    { title: "Tolerans", tools: [["PMIGTOL", "Tolerans", "Frame", 1, [["PMIDATUM", "Referans", "Triangle"], ["PMIGTOL", "Geometrik", "Frame"], ["PMIROUGH", "Yüzey", "Check"]]]] },
    { title: "Düzenle", tools: [["PMIEDIT", "Toleransı Değiştir", "PencilLine", 1, [["PMIEDIT", "Toleransı Değiştir", "PencilLine"], ["PMIDELETE", "Sil", "Trash2"]]], ["PMISHOW", "Göster / Gizle", "Eye", 1]] },
    { title: "Çıktı", tools: [["VIEWBASE", "Teknik Resim", "FileText", 1], ["MARKUP", "İşaretle", "Highlighter", 1]] },
  ] },
  goruntu: { label: "Görüntüleme Araçları", d3: 1, panels: [
    { title: "Görünüş", tools: [["VSREAL", "Gerçekçi", "Aperture", 1, SHOW], ["APPEARANCE", "Malzeme ve Renk", "Palette", 1], ["SCENE", "Sahne ve Işık", "SunMedium", 1]] },
    { title: "Resim", tools: [["RENDER3D", "Resim Oluştur", "Camera", 1], ["IMAGE3D", "Görünüşü Kaydet", "Image", 1]] },
    { title: "Bakış", tools: [["ISO", "Bakış Yönü", "Axis3d", 1, LOOKS], ["EXPLODEVIEW", "Patlat", "Expand", 1], ["SECTION3D", "Kesit", "SquareSplitHorizontal", 1]] },
  ] },
  isaret: { label: "İşaretleme", d3: 1, panels: [
    { title: "İşaretle", tools: [["MARKUP", "Yeni İşaretleme", "Highlighter", 1], ["MARKUPCLOSE", "Kapat", "X", 1]] },
    { title: "Bakış", tools: [["ISO", "Bakış Yönü", "Axis3d", 1, LOOKS], ["SECTION3D", "Kesit", "SquareSplitHorizontal", 1]] },
  ] },
  sac: { label: "Sac Levha", d3: 1, panels: [
    { title: "Taslak", tools: [["SKETCH3D", "Taslak", "PencilRuler", 1, SKETCHES], PLANETOOL] },
    { title: "Taban", tools: [["SHEETBASE", "Taban Flanş", "Square", 1, [["SHEETBASE", "Taban Flanş (Sac)", "Square"], ["SHEETTAB", "Sekme (sac ekle)", "SquarePlus"]]], ["SHEETCONVERT", "Saca Çevir", "PackageOpen", 1], ["SHEETLOFT", "Loft Büküm", "Combine", 1]] },
    { title: "Flanş ve Büküm", tools: [["SHEETFLANGE", "Kenar Flanşı", "CornerDownRight", 1], ["SHEETMITER", "Çevresel Flanş", "Frame", 1, [["SHEETMITER", "Çevresel Flanş", "Frame"], ["SHEETSWEPT", "Süpürülmüş Flanş", "Route"]]], ["SHEETHEM", "Kenar Kıvır", "CornerLeftUp", 1], ["SHEETBEND", "Çizgiden Bük", "CornerRightUp", 1, [["SHEETBEND", "Çizgiden Bük", "CornerRightUp"], ["SHEETJOG", "Basamak", "ChartNoAxesGantt"], ["SHEETCROSS", "Çapraz Kırma", "SquareX"]]]] },
    { title: "Köşe", tools: [["", "Köşeler", "SquareDashedBottom", 1, [["SHEETCORNER", "Kapalı Köşe", "SquareDashedBottom"], ["SHEETWELD", "Kaynaklı Köşe", "Flame"], ["SHEETBREAK", "Köşe Kır / Buda", "TriangleRight"], ["SHEETRELIEF", "Köşe Boşalt", "CircleDashed"], "-", ["FILLETEDGE", "Kenar Yuvarla", "CornerDownRight"], ["CHAMFEREDGE", "Kenara Pah", "TriangleRight"]]], ["SHEETNOTCH", "Büküm Çentiği", "TicketSlash", 1]] },
    { title: "Şekillendir", tools: [["SHEETFORM", "Şekil Verme", "Stamp", 1, [["SHEETFORM", "Şekil Verme Takımı", "Stamp"], ["SHEETFORM T", "Damga (taslaktan)", "Stamp"], ["SHEETGUSSET", "Sac Bayrağı", "Flag"]]], ["SHEETTABSLOT", "Sekme ve Yuva", "Puzzle", 1]] },
    { title: "Kes", tools: [["EXTRUDECUT", "Kes", "SquaresSubtract", 1, [["EXTRUDECUT", "Ekstrüzyon ile Kes", "SquaresSubtract"], ["SHEETNORMALCUT", "Normal Kesme (saca dik)", "Slice"], ["SHEETVENT", "Menfez", "AirVent"]]], ["HOLE", "Delik", "CircleDot", 1, HOLES], ["LINEARPATTERN", "Çoğalt", "Grid2x2", 1, PATTERNS]] },
    { title: "Katla", tools: [["SHEETUNFOLD", "Katları Aç", "UnfoldHorizontal", 1], ["SHEETFOLD", "Katla", "FoldHorizontal", 1], ["SHEETRIP", "Ayrım Hattı", "Split", 1, [["SHEETRIP", "Ayrım Hattı", "Split"], ["SHEETINSERTBENDS", "Büküm Ekle", "FoldVertical"], ["SHEETNOBENDS", "Büküm Yok", "Ban"]]]] },
    { title: "Açınım", tools: [["SHEETFLAT", "Düzleştir", "Maximize", 1, [["SHEETFLAT", "Açınım (düzleştir)", "Maximize"], ["SHEETBENDTABLE", "Büküm Tablolu Açınım", "TableProperties"], ["SHEETKFACTOR", "K Katsayısı Bul", "Calculator"]]], ["VIEWBASE", "Teknik Resim", "FileText", 1], measure(1)] },
  ] },
  profil: { label: "Yapı ve Profil", d3: 1, panels: [
    { title: "İskelet", tools: [["SKETCH3D", "Taslak", "PencilRuler", 1, SKETCHES], PLANETOOL] },
    { title: "Profil", tools: [["PROFILE", "Hazır Profil", "Construction", 1], ["PROFILENEW", "Profil Oluştur", "PenTool", 1, [["PROFILENEW", "Profil Oluştur", "PenTool"], ["PROFILESECTION", "Kesiti Çiz", "Shapes"]]]] },
    { title: "Yapı Sistemi", tools: [["PLACEPROFILE", "Yapı Elemanı", "Frame", 1, [["PLACEPROFILE", "Ana Eleman", "Frame"], ["SECONDARYMEMBER", "Ara Eleman", "AlignVerticalSpaceAround"], ["BASEPLATE", "Bağlantı Levhası", "LayoutPanelTop"]]]] },
    { title: "Birleştir", tools: [["SURFTRIM", "Kırp", "Scissors", 1], ["ENDCAP", "Uç Kapağı", "PanelTop", 1, [["ENDCAP", "Uç Kapağı", "PanelTop"], ["GUSSET", "Berkitme", "Triangle"]]], ["HOLE", "Delik", "CircleDot", 1, HOLES], ["LINEARPATTERN", "Çoğalt", "Grid2x2", 1, PATTERNS]] },
    { title: "Liste", tools: [["CUTLIST", "Kesim Listesi", "List", 1], ["VIEWBASE", "Teknik Resim", "FileText", 1], ["CONFIGS", "Çeşitler", "TableProperties", 1], measure(1)] },
  ] },
  cam: { label: "CAM", d3: 1, panels: [
    { title: "Hazırlık", tools: [["CAMMACHINE", "Tezgah", "Factory", 1], ["CAMSETUP", "Bağlama", "Box", 1, [["CAMSETUP", "Freze Bağlaması", "Box"], ["CAMTURN", "Torna Bağlaması", "Cylinder"], ["CAMTILT", "Eğik Düzlem / Frezeleme Yönü", "Rotate3d"], "-", ["CAMAXIS", "Takım Yönü", "Axis3d"], ["CAMAVOID", "Yasak Bölge", "Ban"]]], ["CAMTOOLS", "Takımlar", "Wrench", 1]] },
    { title: "Plan", tools: [["CAMFEATURES", "Özellikleri Tanı", "ScanSearch", 1], ["CAMPLAN", "İşlem Planı", "ListChecks", 1], ["CAMTBM", "Toleranslı Plan", "Target", 1, [["CAMTBMLIST", "Tolerans Tanı", "Diff"], ["CAMTBM", "Toleranslı Plan", "Target"], ["CAMTBMSET", "Aralıklar", "Settings2"]]]] },
    { title: "İşlem Ekle", tools: [
      ["CAMFACE", "Frezeleme", "Layers", 1, [["CAMFACE", "Alın", "PanelTop"], ["CAMROUGH", "Kaba", "Layers"], ["CAMPOCKET", "Cep", "SquareDashedBottom"], ["CAMCONTOUR", "Kontur", "Spline"], ["CAMENGRAVE", "Çizgi İzle", "PenTool"], ["CAMCHAMFER", "Pah / Kenar Yuvarlatma", "TriangleRight"], ["CAMUNDER", "Alttan Kesme (T-kanal)", "AlignVerticalJustifyEnd"], "-", ["CAMPARALLEL", "Paralel Yüzey", "AlignJustify"], ["CAMWATERLINE", "Sabit Z", "Waves"], "-", ["CAMFIVE", "5 Eksen Yüzey", "Rotate3d"], ["CAMROTARY", "Döner Yüzey (C/A ekseni)", "RefreshCw"], ["CAMRLINE", "Silindirde Çizgi", "PenTool"]]],
      ["CAMDRILL", "Delik", "CircleDot", 1, [["CAMSPOT", "Punta", "Dot"], ["CAMDRILL", "Delme", "CircleDot"], ["CAMTAP", "Kılavuz", "Tornado"], ["CAMREAM", "Rayba", "Circle"], ["CAMBORE", "Bara", "CircleDashed"], ["CAMHELIX", "Helisel", "Tornado"], ["CAMTHREADMILL", "Diş Frezeleme", "Tornado"]]],
      ["CAMTROUGH", "Tornalama", "Cylinder", 1, [["CAMTFACE", "Alın", "PanelRight"], ["CAMTROUGH", "Kaba", "Layers"], ["CAMTFINISH", "Finiş", "Spline"], "-", ["CAMTDRILL", "Delme", "CircleDot"], ["CAMTBORE", "Delik Kaba", "Layers2"], ["CAMTBOREFIN", "Delik Finiş", "Circle"], "-", ["CAMGROOVE", "Kanal", "AlignVerticalSpaceAround"], ["CAMFGROOVE", "Alın Kanalı", "AlignHorizontalSpaceAround"], ["CAMTHREAD", "Diş", "Tornado"], ["CAMPARTOFF", "Kesme", "Scissors"]]]] },
    { title: "Çıktı", tools: [["CAMPATHS", "Takım Yolları", "Route", 1], ["CAMSIM", "Simülasyon", "Play", 1, [["CAMSIM", "Simülasyon", "Play"], ["CAMSTEP", "Adım Adım", "StepForward"]]], ["CAMPOST", "Program (G-kodu)", "FileCode2", 1, [["CAMPOST", "Programı Yaz", "FileCode2"], ["CAMSHEET", "Ayar Sayfası", "ClipboardList"], ["CAMREAD", "Mazatrol Aç", "FileSearch"]]]] },
  ] },
  makine: { label: "Makine Elemanları", d3: 1, panels: [
    { title: "Projelerim", tools: [["MACHPROJECTS", "Projelerim", "LayoutGrid", 1, [["MACHPROJECTS", "Bütün Projeler", "LayoutGrid"], "-", ["MACHVISE", "Mengene", "Hammer"]]], ["", "Vinç ve Halat", "Construction", 1, [["MACHBRIDGE", "Köprülü Vinç", "Construction"], ["MACHMONO", "Monoray Vinç", "MoveHorizontal"], ["MACHJIB", "Kollu Döner Vinç", "Construction"], ["MACHTOWER", "Kule Vinç Kaldırma Halatı", "TowerControl"], "-", ["MACHTACKLE", "Palanga", "Link2"], ["MACHWINCH", "Çekme Vinci", "Anchor"], ["MACHELEVATOR", "Asansör Tahrik Kasnağı", "ArrowUpDown"]]], ["MACHDRAWING", "Teknik Resim", "FileText", 1, [["MACHDRAWING", "Teknik Resim (son hesap)", "FileText"], ["MACHFLAT", "2B Çizim (son hesap)", "PencilRuler"]]]] },
    { title: "Mil ve Yatak", tools: [["MACHSHAFT", "Mil", "Cylinder", 1], ["MACHKEY", "Kama", "RectangleHorizontal", 1, [["MACHKEY", "Kama Hesabı", "RectangleHorizontal"], ["MACHSPLINE", "Kamalı Mil", "Cog"], ["KEYSEAT", "Modele Kama Yuvası Aç", "SquaresSubtract"]]], ["MACHBEARING", "Yatak", "CircleDot", 1, [["MACHBEARING", "Rulman", "CircleDot"], ["MACHPLAIN", "Kaymalı Yatak", "CircleDashed"], ["MACHRING", "Segman", "CircleOff"]]]] },
    { title: "Geçme", tools: [["MACHFIT", "Geçme", "Diff", 1, [["MACHFIT", "ISO Geçme", "Diff"], ["MACHPRESS", "Sıkı Geçme", "Combine"], ["MACHCLAMP", "Sıkma Göbek", "Combine"], ["MACHCONE", "Konik Geçme", "Triangle"], "-", ["MACHTOL", "Toleransları Çizime Aktar", "FileOutput"]]]] },
    { title: "Bağlantı", tools: [["MACHBOLT", "Cıvata", "Bolt", 1, [["MACHBOLT", "Cıvata Bağlantısı", "Bolt"], ["MACHBOLTGROUP", "Cıvata Grubu (kesme)", "Grip"], "-", ["MACHRIVET", "Perçin", "Grip"], ["MACHPIN", "Enine Pim", "Minus"]]], ["MACHWELD", "Kaynak", "Flame", 1, [["MACHWELD", "Köşe Kaynağı", "Flame"], ["MACHWELDGROUP", "Kaynak Grubu", "Flame"], ["MACHWELDFAT", "Kaynak Yorulması", "Activity"], ["MACHSPOT", "Nokta Kaynağı", "CircleDot"], ["MACHHEAT", "Kaynak Isısı ve Ön Tavlama", "Thermometer"], "-", ["MACHVESSEL", "Basınçlı Kap", "Cylinder"]]]] },
    { title: "Güç Aktarma", tools: [["MACHGEAR", "Dişli", "Cog", 1, [["MACHGEAR", "Dişli Çifti", "Cog"], ["MACHBEVEL", "Konik Dişli", "Cog"], ["MACHWORM", "Sonsuz Vida", "Tornado"]]], ["MACHBELT", "Kayış ve Zincir", "Infinity", 1, [["MACHBELT", "Kayış", "Infinity"], ["MACHFLATBELT", "Düz Kayış Tasarımı", "Infinity"], ["MACHVBELT", "V Kayış Tasarımı", "Infinity"], ["MACHSTEPPULLEY", "Kademeli Kasnak", "ChartBarDecreasing"], ["MACHCVT", "Variatör", "Settings2"], "-", ["MACHCHAIN", "Zincir", "Link"]]], ["MACHSCREW", "Vida ve Tork", "Tornado", 1, [["MACHSCREW", "Hareket Vidası", "Tornado"], ["MACHPOWER", "Güç, Tork, Dönme", "Gauge"]]]] },
    { title: "Kaplin ve Fren", tools: [["MACHFLANGE", "Kaplin", "CircleDot", 1, [["MACHFLANGE", "Flanşlı Kaplin", "CircleDot"], ["MACHSLEEVE", "Kovanlı Kaplin", "Cylinder"], ["MACHMUFF", "Zarflı Kaplin", "Cylinder"], ["MACHPINBUSH", "Pimli Burçlu Kaplin", "CircleDot"], ["MACHELASTIC", "Elastik Kaplin Seçimi", "Waves"], ["MACHGEARCOUP", "Dişli Kaplin", "Cog"], ["MACHOLDHAM", "Oldham Kaplini", "Plus"], ["MACHCARDAN", "Kardan Mafsalı", "X"]]], ["MACHDISCCLUTCH", "Kavrama", "Disc", 1, [["MACHDISCCLUTCH", "Diskli Kavrama", "Disc"], ["MACHCONECLUTCH", "Konik Kavrama", "Triangle"], ["MACHJAW", "Çeneli Kavrama", "Columns3"], ["MACHCENTRIFUGAL", "Merkezkaç Kavrama", "RotateCw"], ["MACHSAFETY", "Emniyet Kavraması", "ShieldCheck"], ["MACHHYDRO", "Hidrodinamik Kavrama", "Waves"]]], ["MACHBANDBRAKE", "Fren ve Volan", "CircleDashed", 1, [["MACHBANDBRAKE", "Bantlı Fren", "Infinity"], ["MACHSHOEBRAKE", "Pabuçlu Fren", "PanelLeft"], "-", ["MACHFLYWHEEL", "Volan", "CircleDashed"]]]] },
    { title: "Yay", tools: [["MACHSPRING", "Yay", "Tally4", 1, [["MACHSPRING", "Basma Yayı", "Tally4"], ["MACHTENSION", "Çekme Yayı", "MoveHorizontal"], ["MACHTORSION", "Burulma Yayı", "RotateCw"], ["MACHDISC", "Disk Yayı", "Disc"]]]] },
    { title: "Mukavemet", tools: [["MACHSTRESS", "Gerilme", "CircleDashed", 1, [["MACHSTRESS", "Bileşik Gerilme", "CircleDashed"], ["MACHBEAM", "Kiriş", "Minus"], ["MACHSECTION", "Kesit Özellikleri", "Square"], ["MACHBUCKLING", "Burkulma", "Spline"], ["MACHFATIGUE", "Yorulma", "Activity"], ["MACHTENSILE", "Çekme Deneyi", "ChartLine"]]]] },
    { title: "Kayıtlı", tools: [["MACHINE", "Hesaplarım", "ListChecks", 1]] },
  ] },
  hesapla: { label: "Hesapla", d3: 1, panels: [
    { title: "Ölç", tools: [["MEASURE3D", "Ölç", "Ruler", 1], ["MASSPROP", "Kütle", "Scale3d", 1, [["MASSPROP", "Kütle", "Scale3d"], ["CENTEROFMASS", "Kütle Merkezi İşareti", "Weight"], ["BOUNDINGBOX", "Sınırlandırıcı Kutu", "Box"], ["SECTIONPROP", "Kesit Özellikleri", "Sigma"]]], ["SECTION3D", "Kesit Görünüşü", "SquareSplitHorizontal", 1], ["SENSOR", "Algılayıcı", "BellRing"], ["PARAMETERS", "Parametreler", "Variable"]] },
    { title: "Denetle", tools: [["CHECK3D", "Denetim", "ShieldCheck", 1, [["CHECK3D", "Katı Denetimi", "ShieldCheck"], ["SYMMETRYCHECK", "Simetri", "FlipHorizontal2"], ["COMPAREBODIES", "Karşılaştır", "Diff"], ["DFMCHECK", "Üretilebilirlik", "Wrench"], ["INTERFERE", "Girişim", "TriangleAlert"], ["FEATURETIMES", "Süreler", "Timer"]]]] },
    { title: "Yüzey ve Kalıp", tools: [["CURVATUREANALYSIS", "Yüzey Analizi", "Rainbow", 1, [["CURVATUREANALYSIS", "Eğrilik", "Rainbow"], ["ZEBRA", "Zebra", "AlignJustify"], ["DEVIATIONANALYSIS", "Sapma", "Triangle"]]], ["THICKNESSANALYSIS", "Kalıp ve Döküm", "Layers", 1, MOLDCHECK]] },
    { title: "Tasarım", tools: [["DESIGNSTUDY", "Tasarım Çalışması", "FlaskConical", 1], ["COSTING", "Maliyet ve Çevre", "Coins", 1], ["CONFIGS", "Çeşitler", "TableProperties", 1]] },
  ] },
  montaj: { label: "Montaj", d3: 1, panels: [
    { title: "Parça", tools: [["INSERTPART", "Parça Ekle", "PackagePlus", 1, [["INSERTPART", "Parça Ekle", "PackagePlus"], ["NEWPART", "Yeni Parça", "Package"], ["ASSEMBLY", "Montaja Çevir", "Boxes"]]], ["EDITPART", "Parçayı Aç", "PackageOpen", 1], ["CLOSEPART", "Montaja Dön", "Undo2", 1]] },
    { title: "Yerleştir", tools: [["MATE", "İlişki", "Link2", 1, [["MATE", "İlişki Kur", "Link2"], ["MATEREFERENCE", "Montaj İlişkisi Referansı", "Link2"]]], ["DRAGPART", "Sürükle", "Hand", 1, [["DRAGPART", "Sürükle", "Hand"], ["MOVE3D", "Taşı", "Move3d"], ["ROTATE3D", "Döndür", "Rotate3d"], ["FIXCOMPONENT", "Sabitle", "Anchor"]]], ["COMPONENTPATTERN", "Çoğalt", "Grid2x2", 1, [["COMPONENTPATTERN", "Desen", "Grid2x2"], ["COMPONENTMIRROR", "Aynala", "FlipHorizontal2"]]]] },
    { title: "Denetle", tools: [["INTERFERE", "Girişim", "TriangleAlert", 1], measure(1), ["ASMLIST", "Parça Sayıları", "List", 1]] },
    { title: "Görünüm", tools: [["EXPLODEVIEW", "Patlat", "Expand", 1], ["VSEDGES", "Görünüş", "BoxSelect", 1, [...SHOW, "-", ...LOOKS]]] },
    { title: "Çıktı", tools: [["EXPORTSTEP", "STEP (.stp)", "PackageCheck", 1], ["VIEWBASE", "Teknik Resim", "FileText", 1]] },
  ] },
  sim: { label: "Simülasyon", d3: 1, panels: [
    { title: "Analiz", tools: [["SIMNEW", "Yeni Analiz", "FlaskConical", 1, [["SIMNEW", "Yeni Analiz", "FlaskConical"], ["SIMCOPY", "Kopyala", "Copy"]]], ["SIMMATERIAL", "Malzeme", "Layers", 1]] },
    { title: "Koşullar", tools: [
      ["SIMFIXED", "Mesnetler", "Anchor", 1, [["SIMFIXED", "Ankastre", "Anchor"], ["SIMSLIDER", "Kızak / Simetri", "MoveHorizontal"], ["SIMHINGE", "Menteşe", "CircleDot"], ["SIMDISP", "Yer Değiştirme", "MoveDiagonal"], ["SIMSPRING", "Yaylı", "Tally4"]]],
      ["SIMFORCE", "Yükler", "ArrowDown", 1, [["SIMFORCE", "Kuvvet", "ArrowDown"], ["SIMPRESSURE", "Basınç", "ArrowDownToLine"], ["SIMTORQUE", "Tork", "RotateCw"], ["SIMREMOTE", "Uzak Yük", "Crosshair"], ["SIMBEARING", "Yatak Yükü", "CircleArrowDown"], "-", ["SIMGRAVITY", "Yer Çekimi", "ArrowBigDownDash"], ["SIMSPIN", "Merkezkaç", "Fan"], ["SIMTEMP", "Sıcaklık", "ThermometerSun"], ["SIMMASS", "Kütle", "Weight"]]],
      ["SIMTFIX", "Isı", "Thermometer", 1, [["SIMTFIX", "Sabit Sıcaklık", "Thermometer"], ["SIMCONV", "Taşınım", "Wind"], ["SIMGLOW", "Işınım", "Sun"], ["SIMFLUX", "Isı Akısı", "Flame"], ["SIMPOWER", "Isı Gücü", "Zap"]]]] },
    { title: "Bağlantı ve Ağ", tools: [["SIMCONTACT", "Temas", "Link2", 1], ["SIMMESH", "Ağ", "Grid3x3", 1, [["SIMMESH", "Ağı Gör", "Grid3x3"], ["SIMREFINE", "Yerel Ağ", "Grip"]]]] },
    { title: "Hesap", tools: [["SIMRUN", "Çöz", "Play", 1], ["SIMSTOP", "Durdur", "CircleStop", 1]] },
    { title: "Sonuç", tools: [["SIMSHOW", "Sonuçlar", "ChartColumnBig", 1, [["SIMSHOW", "Göster / Kapat", "ChartColumnBig"], ["SIMANIM", "Canlandır", "Film"], ["SIMPROBE", "Değer Oku", "Pipette"], ["SECTION3D", "Kesit", "SquareSplitHorizontal"]]], ["SIMREPORT", "Rapor", "FileText", 1]] },
  ] },
  hazirlik: { label: "Analiz Hazırlığı", d3: 1, panels: [
    { title: "Denetle", tools: [["CAECHECK", "Geometri Denetimi", "ShieldCheck", 1], ["INTERFERE", "Girişim", "TriangleAlert", 1], measure(1)] },
    { title: "Sadeleştir", tools: [["CAESMALL", "Küçük Delik ve Kavis", "Sparkles", 1], ["DELETEFACE", "Yüzü Sil", "Eraser", 1], ["CONFIGS", "Çeşitler", "TableProperties", 1]] },
    { title: "Böl ve Birleştir", tools: [["SPLITFACE", "Böl", "SquareSplitVertical", 1, [["SPLITFACE", "Yüzü Böl", "SquareSplitVertical"], ["SPLITBODY", "Gövdeyi Böl", "Scissors"]]], ["UNION", "Birleştir", "SquaresUnite", 1, JOINS], ["SKETCH3D", "Taslak", "PencilRuler", 1, [["SKETCH3D", "Taslak", "PencilRuler"], ["PLANE", "Düzlem", "SquareDashed"]]]] },
    { title: "Yüzey", tools: [["SURFPATCH", "Yüzey", "Bandage", 1, [["SURFPATCH", "Yama", "Bandage"], ["SURFPLANAR", "Düzlemsel Yüzey", "Square"], ["SURFKNIT", "Dik", "Link"], ["THICKEN", "Kalınlaştır", "Layers"], ["MIDSURFACE", "Orta Yüzey", "AlignCenterHorizontal"]]]] },
    { title: "Analize Geç", tools: [["SIMMATERIAL", "Malzeme", "Layers", 1], ["SIMMESH", "Ağı Gör", "Grid3x3", 1], ["SIMNEW", "Yeni Analiz", "FlaskConical", 1]] },
  ] },
};
// Every tool of a panel, those in the lists too: [[command, label, icon]]
export const toolsOf = (panel) => panel.tools.flatMap((t) => [...(t[0] ? [t] : []), ...(t[4] || []).filter((x) => x !== "-")]);
