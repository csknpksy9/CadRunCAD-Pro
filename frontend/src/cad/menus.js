// Menu bar and ribbon definitions (AutoCAD classic layout, Turkish labels).
export const MENUS = [
  { id: "dosya", label: "Dosya", items: [
    { l: "Yeni", c: "NEW", k: "Ctrl+N" }, { l: "Aç...", c: "OPEN", k: "Ctrl+O" }, { l: "Projelerim (Bulut)", c: "PROJECTS" }, "-",
    { l: "Yeni Sekme", c: "NEWTAB" }, { l: "Kaydet", c: "QSAVE", k: "Ctrl+S" }, { l: "Farklı Kaydet (.ocad)", c: "SAVEAS" }, { l: "Çizimi Yeniden Adlandır", c: "RENAME" }, "-",
    { l: "Farklı Biçimde Kaydet...", c: "EXPORT", strong: true }, { l: "Dışa Aktar → STEP (.stp)", c: "EXPORTSTEP", strong: true }, { l: "Farklı Kaydet → DWG (AutoCAD 2010)", c: "EXPORTDWG", strong: true }, { l: "Farklı Kaydet → DXF", c: "EXPORTDXF" }, { l: "Dışa Aktar → STL", c: "EXPORTSTL" }, { l: "Dışa Aktar → IGES", c: "EXPORTIGES" }, { l: "Dışa Aktar → SVG", c: "EXPORTSVG" }, "-", { l: "Sayfa Yapısı, Antet ve Çizdir...", c: "PLOT", k: "Ctrl+P" }, { l: "Tüm Paftaları Tek PDF Yap", c: "PUBLISH" }, { l: "Pafta Seti Yöneticisi...", c: "SHEETSET" }, "-",
    { l: "İçe Aktar (DWG, DXF, PDF, PLT, SVG, STEP, FreeCAD, STL...)", c: "IMPORT" }, "-", { l: "Native Masaüstü Sürüm", c: "NATIVE" },
  ] },
  { id: "duzen", label: "Düzen", items: [
    { l: "Geri Al", c: "U", k: "Ctrl+Z" }, { l: "Yinele", c: "REDO", k: "Ctrl+Y" }, "-", { l: "Kes", c: "CUTCLIP", k: "Ctrl+X" }, { l: "Kopyala", c: "COPYCLIP", k: "Ctrl+C" }, { l: "Taban Noktalı Kopyala", c: "COPYBASE", k: "Ctrl+Shift+C" }, { l: "Yapıştır", c: "PASTECLIP", k: "Ctrl+V" }, { l: "Orijinal Koordinatlara Yapıştır", c: "PASTEORIG" }, { l: "Blok Olarak Yapıştır", c: "PASTEBLOCK" }, "-", { l: "Hızlı Seçim...", c: "QSELECT" }, { l: "Benzerlerini Seç", c: "SELECTSIMILAR" }, "-", { l: "Silineni Geri Getir (OOPS)", c: "OOPS" }, { l: "Tümünü Seç", c: "SELECTALL", k: "Ctrl+A" }, { l: "Benzerlerini Seç", c: "SELECTSIMILAR" }, { l: "Sil", c: "ERASE", k: "Del" },
  ] },
  { id: "gorunum", label: "Görünüm", items: [
    { l: "Zoom Kapsam", c: "ZE", k: "Çift orta tık" }, { l: "Zoom Pencere", c: "ZOOM" }, { l: "Zoom Önceki", c: "ZOOMPREVIOUS" }, { l: "Kayıtlı Görünümler", c: "VIEW" }, { l: "Koordinat Sistemi (UCS)", c: "UCS" }, { l: "Yakınlaştır", c: "ZOOMIN" }, { l: "Uzaklaştır", c: "ZOOMOUT" }, { l: "Görünüm Alanları (Tek/İki)", c: "VPORTS" }, { l: "Model / Pafta", c: "LAYOUT" }, "-", { l: "Yeni Pafta", c: "LAYOUTNEW" }, { l: "Paftayı Kopyala", c: "LAYOUTCOPY" }, { l: "Paftayı Yeniden Adlandır", c: "LAYOUTRENAME" }, { l: "Paftayı Sil", c: "LAYOUTDELETE" }, { l: "Görünüm Penceresi Ekle", c: "MVIEW", k: "MV" }, { l: "Pencere Ölçeği", c: "VPSCALE" }, { l: "Pencereyi Kilitle / Aç", c: "VPLOCK" }, { l: "Pencereyi Kırp", c: "VPCLIP" }, { l: "Pencerede Katman Dondur", c: "VPLAYER" }, { l: "Uzay Değiştir (kâğıt / model)", c: "CHSPACE" }, "-", { l: "Nesneleri Gizle", c: "HIDEOBJECTS" }, { l: "Nesneleri Yalıt", c: "ISOLATEOBJECTS" }, { l: "Gizlenenleri Göster", c: "UNISOLATEOBJECTS" }, { l: "Çizgi Kalınlığı Gösterimi", c: "LWDISPLAY" }, { l: "Yeniden Çiz", c: "REGEN" }, "-",
    { l: "2B Çizim Çalışma Alanı", c: "2D" }, { l: "3B Modelleme Çalışma Alanı", c: "3D" }, "-",
    { l: "Üst Görünüş", c: "-VIEWTOP" }, { l: "Ön Görünüş", c: "-VIEWFRONT" }, { l: "Sağ Görünüş", c: "-VIEWRIGHT" }, { l: "Sol Görünüş", c: "-VIEWLEFT" }, { l: "GB İzometrik", c: "-VIEWSWISO" }, { l: "GD İzometrik", c: "-VIEWSEISO" }, "-",
    { l: "Tel Kafes", c: "VSWIRE" }, { l: "Gölgeli", c: "VSSHADED" }, { l: "Kenarlı Gölgeli", c: "VSEDGES" }, { l: "Gerçekçi", c: "VSREAL" }, "-", { l: "Malzeme Görünüşü ve Renk", c: "APPEARANCE" }, { l: "Sahne ve Işık", c: "SCENE" }, { l: "Resim Oluştur (render)", c: "RENDER3D", strong: true }, { l: "Görünüşü Resim Olarak Kaydet", c: "IMAGE3D" },
  ] },
  { id: "ekle", label: "Ekle", items: [
    { l: "Blok Ekle...", c: "INSERT", k: "I" }, { l: "Blok Oluştur...", c: "BLOCK", k: "B" }, { l: "Bloğu Düzenle", c: "BEDIT", k: "BE" }, { l: "Dinamik Blok Parametresi Ekle...", c: "BPARAMETER" }, { l: "Dinamik Blok Değerini Değiştir", c: "BVALUE" }, { l: "Dinamik Bloğu İlk Hâline Döndür", c: "RESETBLOCK" }, { l: "Dinamik Blok Parametresini Sil", c: "BPARAMDEL" }, { l: "Öznitelik Tanımla...", c: "ATTDEF", k: "ATT" }, { l: "Öznitelikleri Düzenle...", c: "EATTEDIT" }, { l: "Bloğu Dosyaya Yaz", c: "WBLOCK", k: "W" }, { l: "Dosyadan Blok", c: "INSERTFILE" }, "-", { l: "Dış Referans (XREF)", c: "XREF", k: "XR" }, { l: "Resim...", c: "IMAGEATTACH" }, { l: "Eksik Resimleri Bağla...", c: "IMAGERELINK" }, { l: "Kırp (XCLIP)", c: "XCLIP", k: "XC" }, { l: "Alan (FIELD)", c: "FIELD" }, { l: "Tabloyu CSV Dosyasından Al", c: "TABLEIMPORT" }, { l: "Tablo", c: "TABLE" }, "-",
    { l: "3B Dosya (STEP/IGES/BREP/FreeCAD)", c: "IMPORT" }, { l: "Mesh (STL/OBJ/3MF/GLTF/PLY/DAE/FBX/3DS...)", c: "IMPORT" }, { l: "2B Çizim (DWG/DXF/PDF/SVG/PLT/nokta)", c: "IMPORT" },
  ] },
  { id: "bicim", label: "Biçim", items: [
    { l: "Katman Yöneticisi...", c: "LAYER" }, { l: "Ölçü Stili...", c: "DIMSTYLE", k: "D" }, { l: "Yazı Stili...", c: "STYLE", k: "ST" }, { l: "Çizgi Tipi Yükle (.lin)", c: "LINETYPE", k: "LT" }, { l: "Genel Çizgi Tipi Ölçeği", c: "LTSCALE", k: "LTS" }, { l: "Nokta Biçimi", c: "PTYPE" }, { l: "Birimler", c: "UNITS", k: "UN" }, { l: "Çizim Sınırları", c: "LIMITS" }, "-",
    { l: "Katman Araçları → Eşle (LAYMCH)", c: "LAYMCH" }, { l: "Katman Araçları → Geçerli Yap", c: "LAYMCUR" }, { l: "Katman Araçları → Yalıt", c: "LAYISO" }, { l: "Katman Araçları → Yalıtımı Kaldır", c: "LAYUNISO" }, { l: "Katman Araçları → Kapat", c: "LAYOFF" }, { l: "Katman Araçları → Dondur", c: "LAYFRZ" }, { l: "Katman Araçları → Tümünü Çöz", c: "LAYTHW" }, { l: "Katman Araçları → Durum Kaydet / Çağır", c: "LAYERSTATE" }, { l: "Katman Araçları → Tek Tek Göster", c: "LAYWALK" }, { l: "Katman Araçları → Katmana Kopyala", c: "COPYTOLAYER" }, { l: "Katman Araçları → Tümünü Aç", c: "LAYON" }, { l: "Katman Araçları → Kilitle", c: "LAYLCK" }, { l: "Katman Araçları → Kilidi Aç", c: "LAYULK" }, { l: "Katman Araçları → Birleştir", c: "LAYMRG" }, { l: "Katman Araçları → Sil", c: "LAYDEL" }, "-",
    { l: "Çizim Sırası", c: "DRAWORDER" }, { l: "Özellik Eşle (MATCHPROP)", c: "MATCHPROP" }, { l: "Özellik Değiştir (CHPROP)", c: "CHPROP" }, { l: "Her Şeyi Katmana Göre Yap", c: "SETBYLAYER" },
  ] },
  { id: "araclar", label: "Araçlar", items: [
    { l: "Grup Oluştur", c: "GROUP" }, { l: "Grubu Çöz", c: "UNGROUP" }, { l: "Temizle (PURGE)", c: "PURGE" }, { l: "Yinelenenleri Sil (OVERKILL)", c: "OVERKILL" }, { l: "Denetle ve Onar (AUDIT)", c: "AUDIT" }, { l: "Komut Tahmini Aç / Kapat", c: "PREDICT" }, { l: "Betik Çalıştır (SCRIPT)", c: "SCRIPT", k: "SCR" }, { l: "Hesap Makinesi", c: "CAL" }, "-", { l: "Mesafe", c: "DIST" }, { l: "Alan", c: "AREA" }, { l: "Kesit Özellikleri (atalet)", c: "REGIONPROPS" }, { l: "Nokta Koordinatı", c: "ID" }, { l: "Listele", c: "LIST" }, { l: "Kütle Özellikleri (3B)", c: "MASSPROP" }, "-",
    { l: "Nesne Kenetleme (F3)", c: "OSNAP" }, { l: "Izgara (F7)", c: "GRID" }, { l: "Orto (F8)", c: "ORTHO" }, { l: "Kenetleme (F9)", c: "SNAP" }, { l: "Polar (F10)", c: "POLAR" }, { l: "Nesne İzleme (F11)", c: "OTRACK" }, { l: "Dinamik Giriş (F12)", c: "DYN" }, { l: "Çizim Ayarları...", c: "DSETTINGS", k: "DS" },
  ] },
  { id: "ciz", label: "Çiz", items: [
    { l: "Line", c: "LINE", k: "L" }, { l: "Construction Line", c: "XLINE", k: "XL" }, { l: "Ray", c: "RAY" }, { l: "Polyline", c: "PLINE", k: "PL" }, { l: "Polygon", c: "POLYGON", k: "POL" }, { l: "Rectangle", c: "RECTANG", k: "REC" }, "-",
    { l: "Arc", c: "ARC", k: "A" }, { l: "Circle", c: "CIRCLE", k: "C" }, { l: "Ellipse", c: "ELLIPSE", k: "EL" }, { l: "Spline", c: "SPLINE", k: "SPL" }, { l: "Point", c: "POINT", k: "PO" }, { l: "Divide", c: "DIVIDE", k: "DIV" }, { l: "Measure", c: "MEASURE", k: "ME" }, { l: "Donut", c: "DONUT", k: "DO" }, { l: "Revision Cloud", c: "REVCLOUD" }, { l: "Multiline", c: "MLINE", k: "ML" }, { l: "Blend Curves", c: "BLEND" }, { l: "Freehand Sketch", c: "SKETCH" }, { l: "2D Solid", c: "SOLID", k: "SO" }, "-",
    { l: "Block → Make", c: "BLOCK", k: "B" }, { l: "Boundary", c: "BOUNDARY", k: "BO" }, { l: "Region", c: "REGION", k: "REG" }, { l: "Region → Birleştir", c: "REGIONUNION" }, { l: "Region → Çıkar", c: "REGIONSUBTRACT" }, { l: "Region → Kesiştir", c: "REGIONINTERSECT" }, { l: "Table", c: "TABLE", k: "TB" }, "-",
    { l: "Hatch", c: "HATCH", k: "H" }, { l: "Gradient", c: "GRADIENT", k: "GD" }, { l: "Text", c: "TEXT", k: "DT" }, { l: "Multiline Text", c: "MTEXT", k: "MT" }, { l: "Arc Text", c: "ARCTEXT" }, { l: "Mürekkep (elle çiz)", c: "INK" }, "-",
    { l: "Modelleme → Kutu", c: "BOX" }, { l: "Modelleme → Silindir", c: "CYLINDER" }, { l: "Modelleme → Küre", c: "SPHERE" }, { l: "Modelleme → Koni", c: "CONE" }, { l: "Modelleme → Torus", c: "TORUS" }, { l: "Modelleme → Kama", c: "WEDGE" },
    { l: "Modelleme → Extrude", c: "EXTRUDE", k: "EXT" }, { l: "Modelleme → Revolve", c: "REVOLVE", k: "REV" },
  ] },
  { id: "olcu", label: "Ölçü", items: [
    { l: "Ölçü Değerini Değiştir (şekil uzar/kısalır)", c: "DIMVALUE", k: "DV", strong: true }, { l: "Doğrusal", c: "DIMLINEAR", k: "DLI" }, { l: "Hizalı", c: "DIMALIGNED", k: "DAL" }, { l: "Yarıçap", c: "DIMRADIUS", k: "DRA" }, { l: "Çap", c: "DIMDIAMETER", k: "DDI" }, { l: "Açısal", c: "DIMANGULAR", k: "DAN" }, { l: "Koordinat (Ordinate)", c: "DIMORDINATE", k: "DOR" }, "-", { l: "Sürekli (Continue)", c: "DIMCONTINUE", k: "DCO" }, { l: "Taban Çizgisi (Baseline)", c: "DIMBASELINE", k: "DBA" }, { l: "Ölçüyü Düzenle (eğik, metin)", c: "DIMEDIT", k: "DED" }, { l: "Ölçü Çizgisini Kes", c: "DIMBREAK" }, { l: "Yeniden Bağla", c: "DIMREASSOCIATE" }, { l: "Merkez İşareti", c: "DIMCENTER", k: "DCE" }, { l: "Ölçü Stili", c: "DIMSTYLE", k: "D" }, "-", { l: "Kılavuz Çizgisi", c: "LEADER", k: "LE" }, "-", { l: "Akıllı Ölçü (DIM)", c: "DIM" }, { l: "Yay Uzunluğu", c: "DIMARC" }, { l: "Kırık Yarıçap", c: "DIMJOGGED" }, { l: "Hızlı Ölçü (QDIM)", c: "QDIM" }, { l: "Ölçü Aralığı Ayarla", c: "DIMSPACE" }, { l: "Ölçü Metni Konumu", c: "DIMTEDIT" }, { l: "Kontrol Ölçüsü", c: "DIMINSPECT" }, { l: "Eksen Çizgisi", c: "CENTERLINE" },
  ] },
  { id: "parametrik", label: "Parametrik", items: [
    { l: "Kısıtları Kendiliğinden Bul", c: "AUTOCONSTRAIN", strong: true }, { l: "Çizerken Kısıt Ekle (aç/kapat)", c: "CONSTRAINTINFER" }, "-",
    { l: "Çakışık", c: "GCCOINCIDENT" }, { l: "Doğrusal Hizalı", c: "GCCOLLINEAR" }, { l: "Eş Merkezli", c: "GCCONCENTRIC" }, { l: "Sabit", c: "GCFIX" }, { l: "Paralel", c: "GCPARALLEL" }, { l: "Dik", c: "GCPERPENDICULAR" }, { l: "Yatay", c: "GCHORIZONTAL" }, { l: "Düşey", c: "GCVERTICAL" }, { l: "Teğet", c: "GCTANGENT" }, { l: "Yumuşak Geçiş", c: "GCSMOOTH" }, { l: "Simetrik", c: "GCSYMMETRIC" }, { l: "Eşit", c: "GCEQUAL" }, "-",
    { l: "Değer Tutan Ölçü → Doğrusal", c: "DCLINEAR" }, { l: "Değer Tutan Ölçü → Hizalı", c: "DCALIGNED" }, { l: "Değer Tutan Ölçü → Yarıçap", c: "DCRADIUS" }, { l: "Değer Tutan Ölçü → Çap", c: "DCDIAMETER" }, { l: "Değer Tutan Ölçü → Açı", c: "DCANGULAR" }, { l: "Var Olan Ölçüleri Değer Tutar Yap", c: "DCCONVERT" }, { l: "Parametreler ve Formüller...", c: "PARAMETERS", k: "PAR" }, "-",
    { l: "Kısıt İşaretlerini Göster / Gizle", c: "CONSTRAINTBAR" }, { l: "Nesnelerin Kısıtlarını Sil", c: "DELCONSTRAINT" },
  ] },
  { id: "model3b", label: "3B Model", items: [
    { l: "Taslak Çiz", c: "SKETCH3D", k: "SK", strong: true }, { l: "Taslağı Düzenle", c: "SKETCHEDIT" }, { l: "Taslağı Bitir", c: "SKETCHCLOSE" }, { l: "Model Kenarını Taslağa Al", c: "CONVERTEDGES" }, { l: "Konstrüksiyon Çizgisi Yap / Geri Al", c: "CONSTRUCTION" }, "-",
    { l: "Extrude", c: "EXTRUDE", k: "EXT" }, { l: "Kes", c: "EXTRUDECUT" }, { l: "Revolve", c: "REVOLVE", k: "REV" }, { l: "Dönel Kes", c: "REVOLVECUT" }, { l: "Süpürme (Sweep)", c: "SWEEP" }, { l: "Süpürerek Kes", c: "SWEEPCUT" }, { l: "Loft", c: "LOFT" }, { l: "Loft Kes", c: "LOFTCUT" }, { l: "Nervür (Rib)", c: "RIB" }, { l: "Helis", c: "HELIX" }, { l: "Yay", c: "SPRING" }, { l: "Delik", c: "HOLE" }, "-",
    { l: "Fillet", c: "FILLETEDGE" }, { l: "Pah", c: "CHAMFEREDGE" }, { l: "Kabuk", c: "SHELL" }, { l: "Eğim (Draft)", c: "DRAFT" }, { l: "Yüzü İt / Çek", c: "MOVEFACE" }, { l: "Yüzü Sil", c: "DELETEFACE" }, { l: "Gövdeyi Böl", c: "SPLITBODY" }, { l: "Gövdeyi Ölçekle", c: "SCALEBODY" }, "-",
    { l: "Doğrusal Desen", c: "LINEARPATTERN" }, { l: "Dairesel Desen", c: "CIRCULARPATTERN" }, { l: "Eğri Boyunca Desen", c: "CURVEPATTERN" }, { l: "Noktalara Desen", c: "POINTPATTERN" }, { l: "Özellik Aynala", c: "MIRRORFEATURE" }, "-",
    { l: "Yardımcı Düzlem", c: "PLANE" }, { l: "Düzlemleri Göster / Gizle", c: "SHOWPLANES" }, { l: "Parametreler ve Formüller...", c: "PARAMETERS" }, { l: "Çeşitler (Konfigürasyon)...", c: "CONFIGS" }, { l: "Mesh'i Katıya Çevir", c: "MESHTOSOLID" }, { l: "Ölç", c: "MEASURE3D" }, { l: "3B Kesit Görünüşü", c: "SECTION3D" },
  ] },
  { id: "unsurlar", label: "Unsurlar", items: [
    { l: "3B Çizgi (3B Taslak)", c: "PATH3D", strong: true }, { l: "Referans Ekseni", c: "REFAXIS" }, "-",
    { l: "Kubbe", c: "DOME" }, { l: "Sarma (kabartma, oyma)", c: "WRAP" }, { l: "Esnetme (bük, burk, sivrilt, uzat)", c: "FLEX" }, { l: "Diş (gerçek vida dişi)", c: "THREAD3D" }, "-",
    { l: "Vida Göbeği", c: "MOUNTBOSS" }, { l: "Ağız Dudağı / Oluğu", c: "LIP" }, { l: "Doldurma Deseni", c: "FILLPATTERN" }, "-",
    { l: "Ayırma Çizgisi (yüzü böl)", c: "SPLITLINE" }, { l: "Gövde Sil / Tut", c: "DELETEBODY" }, "-",
    { l: "Delik veya Mil Çapını Değiştir", c: "ROUNDSIZE" }, { l: "Delik Sil", c: "DELETEHOLE" }, { l: "Gövde Kopyala", c: "COPYBODY" },
  ] },
  { id: "yuzeysac", label: "Yüzey / Sac", items: [
    { l: "Yüzey Uzat", c: "SURFEXTRUDE", strong: true }, { l: "Yüzey Döndür", c: "SURFREVOLVE" }, { l: "Yüzey Süpür", c: "SURFSWEEP" }, { l: "Yüzey Loft", c: "SURFLOFT" }, { l: "Yama (kenarları kapat)", c: "SURFPATCH" }, { l: "Yüzey Ötele / Kopyala", c: "SURFOFFSET" }, "-",
    { l: "Yüzey Kırp", c: "SURFTRIM" }, { l: "Yüzeyleri Dik", c: "SURFKNIT" }, { l: "Yüzeyi Uzat", c: "SURFEXTEND" }, { l: "Cetvel Yüzey", c: "SURFRULED" }, { l: "Orta Yüzey", c: "MIDSURFACE" }, { l: "Kalınlaştır", c: "THICKEN" }, { l: "Yüzü Değiştir", c: "REPLACEFACE" }, "-",
    { l: "Kalıbı Böl (dişi ve erkek)", c: "MOLDSPLIT", strong: true }, { l: "Maça", c: "MOLDCORE" }, "-",
    { l: "Sac Taban", c: "SHEETBASE", strong: true }, { l: "Katıyı Saca Çevir", c: "SHEETCONVERT" }, { l: "Kenar Bük", c: "SHEETFLANGE" }, { l: "Kıvır", c: "SHEETHEM" }, { l: "Taslaktan Bük", c: "SHEETBEND" }, { l: "Basamak", c: "SHEETJOG" }, { l: "Köşeyi Kapat", c: "SHEETCORNER" }, { l: "Köşe Boşaltma", c: "SHEETRELIEF" }, { l: "Şekillendirme (kabartma, panjur, köprü)", c: "SHEETFORM" }, { l: "Loft Büküm (iki taslak arası)", c: "SHEETLOFT" }, { l: "Açınım", c: "SHEETFLAT" },
  ] },
  { id: "mesh", label: "Mesh", items: [
    { l: "Mesh Dosyası Aç (STL, OBJ, 3MF, PLY)", c: "IMPORT", strong: true }, { l: "Gövdeyi Mesh'e Çevir", c: "MESHMAKE" }, "-",
    { l: "Denetle", c: "MESHINFO" }, { l: "Onar", c: "MESHREPAIR", strong: true }, { l: "Sadeleştir", c: "MESHREDUCE" }, { l: "Sıklaştır", c: "MESHREFINE" }, { l: "Yumuşat", c: "MESHSMOOTH" }, { l: "Ölçekle (inç, metre)", c: "MESHSCALE" }, "-",
    { l: "Düzlemle Kes", c: "MESHCUT" }, { l: "Yüzeye Doku Ver", c: "MESHTEXTURE" }, { l: "Mesh'leri Birleştir", c: "MESHMERGE" }, { l: "Ayrı Parçalara Böl", c: "MESHPARTS" }, "-",
    { l: "Kesitini Taslak Yap", c: "MESHSECTION" }, { l: "Katıya Çevir", c: "MESHSOLID", strong: true },
  ] },
  { id: "profil", label: "Yapı", items: [
    { l: "Hazır Profil Yerleştir...", c: "PROFILE", strong: true }, { l: "Kendi Profilini Oluştur", c: "PROFILENEW", strong: true }, { l: "Profil Kesitini Çizime veya Taslağa Koy", c: "PROFILESECTION" }, "-",
    { l: "Ara Eleman (profiller arasına)", c: "SECONDARYMEMBER" }, { l: "Bağlantı Levhası (taban, cıvatalı)", c: "BASEPLATE" }, { l: "Profil Kırp", c: "SURFTRIM" }, { l: "Uç Kapağı", c: "ENDCAP" }, { l: "Berkitme Levhası", c: "GUSSET" }, { l: "Delik", c: "HOLE" }, "-",
    { l: "Kesim Listesi", c: "CUTLIST" },
  ] },
  { id: "cam", label: "CAM", items: [
    { l: "Tezgah ve Kumanda...", c: "CAMMACHINE" }, { l: "Freze Bağlaması", c: "CAMSETUP", strong: true }, { l: "Torna Bağlaması", c: "CAMTURN", strong: true }, { l: "Eğik Düzlem Ekle (3+2 eksen)", c: "CAMTILT" }, { l: "Takım Yönü / Dönme Ekseni", c: "CAMAXIS" }, { l: "Yasak Bölge (pabuçlar)", c: "CAMAVOID" }, { l: "Takım Listesi...", c: "CAMTOOLS" }, "-",
    { l: "Özellikleri Tanı", c: "CAMFEATURES" }, { l: "İşlem Planı Oluştur", c: "CAMPLAN", strong: true }, { l: "Takım Yollarını Hesapla", c: "CAMPATHS" }, "-",
    { l: "Toleransları Tanı...", c: "CAMTBMLIST" }, { l: "Toleransa Göre Plan", c: "CAMTBM" }, { l: "Tolerans Aralıkları...", c: "CAMTBMSET" }, "-",
    { l: "Simülasyon", c: "CAMSIM", strong: true }, { l: "Adım Adım İzle", c: "CAMSTEP" }, { l: "Programı Yaz (G-kodu)...", c: "CAMPOST", strong: true }, { l: "Ayar Sayfası...", c: "CAMSHEET" }, { l: "Mazatrol Programını Göster (.PBQ)...", c: "CAMREAD" },
  ] },
  { id: "hesapla", label: "Hesapla", items: [
    { l: "3B Ölç", c: "MEASURE3D" }, { l: "Kütle Özellikleri", c: "MASSPROP", strong: true }, { l: "Kesit Özellikleri", c: "SECTIONPROP" }, { l: "3B Kesit Görünüşü Aç / Kapat", c: "SECTION3D" }, { l: "Algılayıcı Ekle / Listele", c: "SENSOR" }, "-",
    { l: "Katı Denetimi", c: "CHECK3D" }, { l: "Simetri Denetimi", c: "SYMMETRYCHECK" }, { l: "İki Gövdeyi Karşılaştır", c: "COMPAREBODIES" }, { l: "Üretilebilirlik", c: "DFMCHECK" }, { l: "Hesaplama Süreleri", c: "FEATURETIMES" }, "-",
    { l: "Et Kalınlığı", c: "THICKNESSANALYSIS" }, { l: "Eğim Analizi", c: "DRAFTANALYSIS" }, { l: "Ters Açı ve Ayırma Çizgisi", c: "UNDERCUTANALYSIS" }, { l: "Eğrilik", c: "CURVATUREANALYSIS" }, { l: "Zebra Çizgileri Aç / Kapat", c: "ZEBRA" }, { l: "Yüzler Arası Sapma", c: "DEVIATIONANALYSIS" }, "-",
    { l: "Tasarım Çalışması", c: "DESIGNSTUDY" }, { l: "Maliyet ve Çevre Etkisi...", c: "COSTING", strong: true },
  ] },
  { id: "mbd", label: "3B Ölçü", items: [
    { l: "Otomatik Ölçülendir", c: "PMIAUTO", strong: true }, { l: "3B Ölçü Ver", c: "PMIDIM", strong: true }, "-", { l: "Referans (Datum)...", c: "PMIDATUM" }, { l: "Geometrik Tolerans...", c: "PMIGTOL" }, { l: "Yüzey Dokusu...", c: "PMIROUGH" }, "-",
    { l: "Toleransı veya Sembolü Değiştir", c: "PMIEDIT" }, { l: "Sil", c: "PMIDELETE" }, { l: "3B Ölçüleri Göster / Gizle", c: "PMISHOW" }, "-", { l: "Görünüş Üzerine İşaretleme", c: "MARKUP", strong: true },
  ] },
  { id: "montaj", label: "Montaj", items: [
    { l: "Bu Modeli Montaja Çevir", c: "ASSEMBLY" }, { l: "Yeni Parça", c: "NEWPART" }, { l: "Parça Ekle (kopya veya dosya)", c: "INSERTPART", strong: true }, { l: "Parçayı Aç", c: "EDITPART" }, { l: "Montaja Dön", c: "CLOSEPART" }, "-",
    { l: "İlişki Kur", c: "MATE", strong: true }, { l: "Bileşeni Sürükle", c: "DRAGPART" }, { l: "Bileşeni Taşı", c: "MOVE3D" }, { l: "Bileşeni Döndür", c: "ROTATE3D" }, { l: "Sabitle / Serbest Bırak", c: "FIXCOMPONENT" }, { l: "Bileşen Deseni", c: "COMPONENTPATTERN" }, { l: "Bileşeni Aynala", c: "COMPONENTMIRROR" }, "-",
    { l: "Girişim Denetimi", c: "INTERFERE" }, { l: "Patlatılmış Görünüş", c: "EXPLODEVIEW" }, { l: "Parça Sayıları ve Kütle", c: "ASMLIST" },
  ] },
  { id: "analiz", label: "Analiz", items: [
    { l: "Yeni Analiz...", c: "SIMNEW", strong: true }, { l: "Analizi Kopyala", c: "SIMCOPY" }, { l: "Malzeme Değerleri...", c: "SIMMATERIAL" }, "-",
    { l: "Mesnet → Ankastre", c: "SIMFIXED" }, { l: "Mesnet → Kızak / Simetri", c: "SIMSLIDER" }, { l: "Mesnet → Menteşe", c: "SIMHINGE" }, { l: "Mesnet → Verilen Yer Değiştirme", c: "SIMDISP" }, { l: "Mesnet → Yaylı", c: "SIMSPRING" }, "-",
    { l: "Yük → Kuvvet", c: "SIMFORCE" }, { l: "Yük → Basınç", c: "SIMPRESSURE" }, { l: "Yük → Tork", c: "SIMTORQUE" }, { l: "Yük → Uzak Yük", c: "SIMREMOTE" }, { l: "Yük → Yatak Yükü", c: "SIMBEARING" }, { l: "Yük → Yer Çekimi", c: "SIMGRAVITY" }, { l: "Yük → Merkezkaç", c: "SIMSPIN" }, { l: "Yük → Sıcaklık Değişimi", c: "SIMTEMP" }, { l: "Yük → Dağıtılmış Kütle", c: "SIMMASS" }, "-",
    { l: "Isı → Sabit Sıcaklık", c: "SIMTFIX" }, { l: "Isı → Taşınım", c: "SIMCONV" }, { l: "Isı → Işınım", c: "SIMGLOW" }, { l: "Isı → Isı Akısı", c: "SIMFLUX" }, { l: "Isı → Isı Gücü", c: "SIMPOWER" }, "-",
    { l: "Yüzler Arası Temas", c: "SIMCONTACT" }, { l: "Yerel Ağ Sıklığı", c: "SIMREFINE" }, { l: "Ağı Gör", c: "SIMMESH" }, { l: "Çöz", c: "SIMRUN", strong: true }, { l: "Durdur", c: "SIMSTOP" }, "-",
    { l: "Sonucu Göster / Kapat", c: "SIMSHOW" }, { l: "Canlandır", c: "SIMANIM" }, { l: "Noktadaki Değeri Oku", c: "SIMPROBE" }, { l: "Rapor", c: "SIMREPORT" }, "-",
    { l: "Hazırlık → Geometriyi Denetle", c: "CAECHECK" }, { l: "Hazırlık → Küçük Delik ve Kavisleri Kaldır", c: "CAESMALL" }, { l: "Hazırlık → Yüzü Böl", c: "SPLITFACE" },
  ] },
  { id: "teknik", label: "Teknik Resim", items: [
    { l: "Boyut Toleransı ve Geçme...", c: "DIMTOL" }, { l: "Geçme Sorgula (ISO 286)", c: "FITS" }, "-", { l: "Geometrik Tolerans...", c: "TOLERANCE", k: "TOL" }, { l: "Referans (Datum)...", c: "DATUM" }, "-",
    { l: "Yüzey Dokusu...", c: "ROUGHNESS" }, { l: "Kaynak...", c: "WELD" }, { l: "Kenar Durumu...", c: "EDGE" }, { l: "Diş (Vida)", c: "THREAD" }, "-",
    { l: "Parça Numarası (Balon)...", c: "BALLOON" }, { l: "Parça Listesi", c: "PARTSLIST" }, "-", { l: "3B Modelden Teknik Resim...", c: "VIEWBASE", strong: true }, { l: "Görünüş Ekle", c: "VIEWADD" }, { l: "Kesit Görünüş", c: "SECTIONVIEW" }, { l: "Detay Görünüş", c: "DETAILVIEW" }, { l: "Görünüşleri Güncelle", c: "VIEWUPDATE" }, "-", { l: "Kesit Çizgisi...", c: "SECTIONMARK" }, { l: "Kırılma Çizgisi", c: "BREAKLINE" }, "-", { l: "Sembolü Düzenle", c: "SYMEDIT" }, { l: "Kâğıt, Çerçeve ve Antet...", c: "PLOT" },
  ] },
  { id: "degistir", label: "Değiştir", items: [
    { l: "Move", c: "MOVE", k: "M" }, { l: "Copy", c: "COPY", k: "CO" }, { l: "Rotate", c: "ROTATE", k: "RO" }, { l: "Scale", c: "SCALE", k: "SC" }, { l: "Mirror", c: "MIRROR", k: "MI" }, { l: "Stretch", c: "STRETCH", k: "S" }, "-",
    { l: "Align", c: "ALIGN", k: "AL" }, { l: "Lengthen", c: "LENGTHEN", k: "LEN" }, "-", { l: "Erase", c: "ERASE", k: "E" }, { l: "Offset", c: "OFFSET", k: "O" }, { l: "Trim", c: "TRIM", k: "TR" }, { l: "Extend", c: "EXTEND", k: "EX" }, { l: "Break", c: "BREAK", k: "BR" }, { l: "Break at Point", c: "BREAKATPOINT" }, { l: "Join", c: "JOIN", k: "J" }, "-",
    { l: "Fillet", c: "FILLET", k: "F" }, { l: "Chamfer", c: "CHAMFER", k: "CHA" }, { l: "Array", c: "ARRAY", k: "AR" }, { l: "Explode", c: "EXPLODE", k: "X" }, { l: "Copy Nested", c: "NCOPY" }, { l: "Polyline Edit", c: "PEDIT", k: "PE" }, { l: "Spline Edit", c: "SPLINEDIT", k: "SPE" }, { l: "Hatch Edit", c: "HATCHEDIT", k: "HE" }, { l: "Reverse", c: "REVERSE" }, { l: "Text Edit", c: "TEXTEDIT", k: "ED" }, { l: "Table Cell Edit", c: "TABLEDIT" }, { l: "Table Rows / Columns", c: "TABLEMODIFY" }, { l: "Text → Büyük/Küçük Harf", c: "TCASE" }, { l: "Text → Numaralandır", c: "TCOUNT" }, { l: "Text → Tek Metinde Birleştir", c: "TXT2MTXT" }, { l: "Draw Order", c: "DRAWORDER", k: "DR" }, { l: "Match Properties", c: "MATCHPROP", k: "MA" }, "-",
    { l: "3B → Union", c: "UNION" }, { l: "3B → Subtract", c: "SUBTRACT" }, { l: "3B → Intersect", c: "INTERSECT" }, 
    { l: "3B → Gövde Deseni", c: "PATTERN3D" }, { l: "3B → Taşı", c: "MOVE3D" }, { l: "3B → Döndür", c: "ROTATE3D" }, { l: "3B → Ayna", c: "MIRROR3D" },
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
    { title: "Blok", tools: [["INSERT", "Insert Block", "PackagePlus", 1], ["BLOCK", "Create", "Package", 1], ["BEDIT", "Edit", "PackageOpen"], ["BPARAMETER", "Dynamic", "Zap"], ["ATTDEF", "Attribute", "Tag"], ["EATTEDIT", "Edit Attr", "Tags"]] },
    { title: "Özellikler", props: true, tools: [["MATCHPROP", "Copy Entity Formatting", "Paintbrush", 1]] },
    { title: "Gruplar", tools: [["GROUP", "Group", "Group", 1], ["UNGROUP", "Ungroup", "Ungroup"]] },
    { title: "Araçlar", tools: [["DIST", "Measure", "Ruler", 1], ["AREA", "Area", "SquareDashed"], ["ID", "ID Point", "Crosshair"], ["LIST", "List", "List"]] },
    { title: "Pano", tools: [["PASTECLIP", "Paste", "ClipboardPaste", 1], ["CUTCLIP", "Cut", "Scissors"], ["COPYCLIP", "Copy Clip", "ClipboardCopy"], ["COPYBASE", "Copy Base", "Clipboard"]] },
  ] },
  ekle: { label: "Ekle", panels: [
    { title: "Blok", tools: [["INSERT", "Insert", "PackagePlus", 1], ["BLOCK", "Create Block", "Package", 1], ["BURST", "Burst", "Bomb"], ["EXPLODE", "Explode", "Bomb"], ["ATTDEF", "Attribute", "Tag"], ["EATTEDIT", "Edit Attr", "Tags"], ["WBLOCK", "Write Block", "FileOutput"], ["INSERTFILE", "From File", "FileInput"]] },
    { title: "Referans", tools: [["XREF", "XRef", "Link", 1], ["IMAGEATTACH", "Image", "Image", 1], ["XCLIP", "Clip", "Crop"], ["NCOPY", "Copy Nested", "Copy"], ["FIELD", "Field", "Braces"], ["TABLEIMPORT", "CSV Tablo", "Table"]] },
    { title: "İçe Aktar", tools: [["IMPORT", "Dosya İçe Aktar", "FileInput", 1], ["OPEN", "Proje Aç", "FolderOpen", 1], ["PROJECTS", "Projelerim", "Cloud", 1]] },
    { title: "Dışa Aktar", tools: [["EXPORTDWG", "DWG", "FileCheck2", 1], ["EXPORTDXF", "DXF", "FileCode2", 1], ["EXPORTSVG", "SVG", "FileImage", 1], ["EXPORTSTEP", "STEP (.stp)", "PackageCheck", 1]] },
    { title: "Kaydet", tools: [["QSAVE", "Kaydet", "Save", 1], ["SAVEAS", ".ocad İndir", "Download", 1]] },
  ] },
  olculendirme: { label: "Ölçülendirme", panels: [
    { title: "Metin", tools: [["MTEXT", "Multiline", "Type", 1], ["TEXT", "Single Line", "Text"], ["TEXTEDIT", "Edit Text", "PencilLine"], ["FIND", "Find/Replace", "Search"], ["SCALETEXT", "Scale Text", "ALargeSmall"], ["JUSTIFYTEXT", "Justify", "AlignCenter"], ["STYLE", "Text Style", "CaseSensitive"], ["ARCTEXT", "Arc Text", "Rainbow"], ["TCASE", "Case", "CaseUpper"]] },
    { title: "Ölçüler", tools: [["DIM", "Dimension", "Ruler", 1], ["DIMVALUE", "Değeri Değiştir", "PencilRuler", 1], ["DIMLINEAR", "Linear", "Ruler"], ["DIMALIGNED", "Aligned", "MoveDiagonal2"], ["DIMANGULAR", "Angular", "Triangle"], ["DIMARC", "Arc Length", "Rainbow"], ["DIMRADIUS", "Radius", "Radius"], ["DIMDIAMETER", "Diameter", "Diameter"], ["DIMJOGGED", "Jogged", "Zap"], ["DIMORDINATE", "Ordinate", "Locate"], ["QDIM", "Quick Dim", "Sparkles", 1], ["DIMCONTINUE", "Continue", "ChevronsRight"], ["DIMBASELINE", "Baseline", "AlignStartVertical"], ["DIMSPACE", "Adjust Space", "SeparatorHorizontal"], ["DIMTEDIT", "Text Position", "Move"], ["DIMINSPECT", "Inspect", "ScanSearch"], ["DIMOVERRIDE", "Precision", "Hash"], ["DIMUPDATE", "Update", "RefreshCw"], ["DIMSTYLE", "Dim Style", "Settings2"]] },
    { title: "Teknik Resim (ISO)", tools: [["DIMTOL", "Tolerans", "Diff", 1], ["TOLERANCE", "Geometrik", "Frame", 1], ["DATUM", "Referans", "Triangle"], ["ROUGHNESS", "Yüzey", "Check"], ["WELD", "Kaynak", "Flame"], ["EDGE", "Kenar", "CornerDownRight"], ["THREAD", "Diş", "CircleDashed"], ["BALLOON", "Balon", "CircleDot"], ["PARTSLIST", "Parça Listesi", "Table"], ["SECTIONMARK", "Kesit Çizgisi", "Scissors"], ["BREAKLINE", "Kırılma", "Activity"], ["FITS", "Geçme", "Calculator"]] },
    { title: "Görünüşler", tools: [["VIEWBASE", "3B'den Teknik Resim", "Box", 1], ["SECTIONVIEW", "Kesit", "Scissors"], ["DETAILVIEW", "Detay", "ZoomIn"], ["VIEWUPDATE", "Güncelle", "RefreshCw"]] },
    { title: "Merkez", tools: [["DIMCENTER", "Center Mark", "Crosshair", 1], ["CENTERLINE", "Centerline", "SeparatorVertical", 1]] },
    { title: "Kılavuzlar", tools: [["LEADER", "Multileader", "MessageSquareText", 1], ["MLEADERALIGN", "Align", "AlignHorizontalJustifyEnd"], ["MLEADERCOLLECT", "Collect", "Combine"]] },
    { title: "Tablolar", tools: [["TABLE", "Table", "Table", 1], ["TABLEDIT", "Edit Cell", "TableProperties"], ["DATAEXTRACTION", "Extract Data", "DatabaseZap"]] },
    { title: "İşaretleme", tools: [["REVCLOUD", "Revision Cloud", "Cloud", 1], ["WIPEOUT", "Wipeout", "Square"], ["HATCH", "Hatch", "Hash"]] },
    { title: "Sorgula", tools: [["DIST", "Distance", "Ruler"], ["AREA", "Area", "SquareDashed"], ["MEASUREANGLE", "Angle", "Triangle"], ["ID", "ID Point", "Crosshair"], ["LIST", "List", "List"], ["DIVIDE", "Divide", "Ellipsis"], ["MEASURE", "Measure", "Ruler"], ["HELP", "Komutlar", "CircleHelp"]] },
  ] },
  teknik: { label: "Teknik Resim", panels: [
    { title: "Pafta", tools: [["VIEWBASE", "Yeni Teknik Resim", "FilePlus2", 1], ["PLOT", "Antet ve Sayfa", "PanelBottom", 1], ["PUBLISH", "Paftaları Bas", "Printer"], ["SHEETSET", "Pafta Seti", "BookOpen"], ["LAYOUTDELETE", "Paftayı Sil", "Trash2"]] },
    { title: "Görünüşler", tools: [["VIEWADD", "Görünüş Ekle", "Box", 1], ["SECTIONVIEW", "Kesit", "Scissors", 1], ["DETAILVIEW", "Detay", "ZoomIn"], ["VIEWUPDATE", "Güncelle", "RefreshCw"], ["BREAKLINE", "Kırılma", "Activity"]] },
    { title: "Ölçüler", tools: [["DIM", "Ölçü", "Ruler", 1], ["DIMLINEAR", "Doğrusal", "MoveHorizontal"], ["DIMDIAMETER", "Çap", "Diameter"], ["DIMRADIUS", "Yarıçap", "Radius"], ["DIMANGULAR", "Açı", "Triangle"], ["QDIM", "Hızlı Ölçü", "Sparkles"], ["DIMCONTINUE", "Zincir", "ChevronsRight"], ["DIMBASELINE", "Tabandan", "AlignStartVertical"], ["THREAD", "Diş", "CircleDashed"], ["DIMCENTER", "Merkez", "Crosshair"]] },
    { title: "Toleranslar", tools: [["TOLERANCE", "Geometrik Tolerans", "Frame", 1], ["DATUM", "Referans", "Triangle", 1], ["DIMTOL", "Boyut Toleransı", "Diff"], ["FITS", "Geçme Sorgula", "Calculator"]] },
    { title: "Semboller", tools: [["ROUGHNESS", "Yüzey Pürüzlülüğü", "Check", 1], ["WELD", "Kaynak", "Flame", 1], ["EDGE", "Kenar Durumu", "CornerDownRight"], ["SYMEDIT", "Sembolü Düzenle", "PencilLine"]] },
    { title: "Notlar", tools: [["MTEXT", "Not", "Type", 1], ["LEADER", "Kılavuzlu Not", "MessageSquareText"], ["BALLOON", "Balon", "CircleDot"], ["PARTSLIST", "Parça Listesi", "Table"], ["TABLE", "Tablo", "Table"]] },
    { title: "Düzenle", tools: [["MOVE", "Taşı", "Move"], ["ERASE", "Sil", "Eraser"], ["DIMTEDIT", "Ölçü Yazısı", "AlignCenter"]] },
  ] },
  murekkep: { label: "Çizim Mürekkebi", panels: [
    { title: "Elle Çiz", tools: [["INK", "Mürekkep", "PenTool", 1]] },
    { title: "Düzelt", tools: [["TRIM", "Trim", "Scissors"], ["EXTEND", "Extend", "ArrowRightToLine"], ["FILLET", "Fillet", "CornerDownRight"], ["JOIN", "Join", "Link"], ["ERASE", "Erase", "Eraser"], ["MOVE", "Move", "Move"]] },
    { title: "Kesinleştir", tools: [["AUTOCONSTRAIN", "Kısıtları Bul", "Wand2", 1], ["DIMVALUE", "Değeri Değiştir", "PencilRuler", 1], ["DIM", "Ölçü", "Ruler", 1]] },
  ] },
  parametrik: { label: "Parametrik", panels: [
    { title: "Geometrik Kısıtlar", tools: [["AUTOCONSTRAIN", "Kendiliğinden Bul", "Wand2", 1], ["GCCOINCIDENT", "Çakışık", "Dot"], ["GCCOLLINEAR", "Hizalı", "Slash"], ["GCCONCENTRIC", "Eş Merkezli", "CircleDot"], ["GCFIX", "Sabit", "Anchor"], ["GCPARALLEL", "Paralel", "Pause"], ["GCPERPENDICULAR", "Dik", "CornerDownLeft"], ["GCHORIZONTAL", "Yatay", "Minus"], ["GCVERTICAL", "Düşey", "SeparatorVertical"], ["GCTANGENT", "Teğet", "Rainbow"], ["GCSMOOTH", "Yumuşak", "Spline"], ["GCSYMMETRIC", "Simetrik", "FlipHorizontal2"], ["GCEQUAL", "Eşit", "Equal"]] },
    { title: "Değer Tutan Ölçüler", tools: [["DCLINEAR", "Doğrusal", "Ruler", 1], ["DCALIGNED", "Hizalı", "MoveDiagonal2"], ["DCRADIUS", "Yarıçap", "Radius"], ["DCDIAMETER", "Çap", "Diameter"], ["DCANGULAR", "Açı", "Triangle"], ["DCCONVERT", "Ölçüyü Dönüştür", "Lock"]] },
    { title: "Yönet", tools: [["PARAMETERS", "Parametreler", "Variable", 1], ["CONSTRAINTINFER", "Çizerken Ekle", "Magnet"], ["CONSTRAINTBAR", "İşaretler", "Eye"], ["DELCONSTRAINT", "Kısıtları Sil", "Trash2"]] },
  ] },
  gorunum: { label: "Görünüm", panels: [
    { title: "Gezinme", tools: [["ZE", "Extents", "Maximize", 1], ["ZOOM", "Window", "ZoomIn"], ["ZOOMIN", "Zoom In", "Plus"], ["ZOOMOUT", "Zoom Out", "Minus"], ["PAN", "Pan", "Hand"], ["ZOOMPREVIOUS", "Previous", "Undo2"], ["VIEW", "Named Views", "Bookmark"], ["UCS", "UCS", "Axis3d"], ["REGEN", "Regen", "RefreshCw"]] },
    { title: "Görünüm Alanları", tools: [["VPORTS", "Viewports", "Columns2", 1]] },
    { title: "Pafta", tools: [["MODELSPACE", "Model", "Square", 1], ["LAYOUT", "Layout", "FileText", 1], ["LAYOUTNEW", "New Layout", "FilePlus"], ["MVIEW", "Viewport", "PictureInPicture2", 1], ["VPSCALE", "Vp Scale", "Scaling"], ["VPLOCK", "Vp Lock", "Lock"], ["VPCLIP", "Vp Clip", "Crop"], ["VPLAYER", "Vp Freeze", "Snowflake"], ["CHSPACE", "Change Space", "ArrowLeftRight"]] },
    { title: "Nesneler", tools: [["HIDEOBJECTS", "Hide", "EyeOff"], ["ISOLATEOBJECTS", "Isolate", "Focus"], ["UNISOLATEOBJECTS", "Show All", "Eye"]] },
    { title: "Gösterim", tools: [["LWDISPLAY", "Lineweight", "Minus"], ["GRID", "Grid", "Grid3x3"], ["ORTHO", "Ortho", "Plus"]] },
  ] },
  yonet: { label: "Yönet", panels: [
    { title: "Temizle", tools: [["PURGE", "Purge", "Trash", 1], ["OVERKILL", "Overkill", "CopyX", 1], ["AUDIT", "Audit", "ShieldCheck", 1]] },
    { title: "Stiller", tools: [["DIMSTYLE", "Dim Style", "Ruler", 1], ["STYLE", "Text Style", "CaseSensitive", 1], ["LINETYPE", "Linetype", "Minus"], ["LTSCALE", "LT Scale", "Scaling"], ["UNITS", "Units", "Ruler"], ["DSETTINGS", "Settings", "Settings2"]] },
    { title: "Katmanlar", tools: [["LAYERSTATE", "States", "Bookmark"], ["LAYFRZ", "Freeze", "Snowflake"], ["LAYTHW", "Thaw", "Sun"], ["LAYWALK", "Walk", "Footprints"], ["LAYER", "Layer Manager", "Layers", 1], ["LAYMRG", "Layer Merge", "Merge"], ["LAYDEL", "Layer Delete", "Trash2"], ["LAYISO", "Isolate", "Focus"], ["LAYUNISO", "Unisolate", "ScanEye"]] },
    { title: "Seçim", tools: [["SELECTALL", "Select All", "MousePointerSquareDashed", 1], ["SELECTSIMILAR", "Select Similar", "MousePointer2"], ["QSELECT", "Quick Select", "Filter", 1]] },
  ] },
  cikti: { label: "Çıktı", panels: [
    { title: "Çizdir", tools: [["PLOT", "Sayfa ve Çizdir", "Printer", 1], ["EXPORTPDF", "PDF", "FileText", 1], ["EXPORTPNG", "PNG", "Image", 1], ["PUBLISH", "Tüm Paftalar", "Files", 1], ["SHEETSET", "Pafta Seti", "BookOpen", 1], ["LAYOUT", "Pafta", "FileText", 1]] },
    { title: "Dışa Aktar", tools: [["EXPORTDWG", "DWG", "FileCheck2", 1], ["EXPORTDXF", "DXF", "FileCode2", 1], ["EXPORTSVG", "SVG", "FileImage", 1]] },
  ] },
  express: { label: "Express Tools", panels: [
    { title: "Bloklar", tools: [["BURST", "Burst", "Bomb", 1], ["NCOPY", "Copy Nested", "Copy"], ["XCLIP", "Clip", "Crop"]] },
    { title: "Bölge", tools: [["REGION", "Region", "Square", 1], ["REGIONUNION", "Union", "SquaresUnite"], ["REGIONSUBTRACT", "Subtract", "SquaresSubtract"], ["REGIONINTERSECT", "Intersect", "SquaresIntersect"], ["REGIONPROPS", "Properties", "Sigma"]] },
    { title: "Değiştir", tools: [["MOCORO", "Move/Copy/Rotate", "Move3d"], ["BLEND", "Blend", "Spline"], ["SPLINEDIT", "Edit Spline", "Spline"], ["OVERKILL", "Overkill", "CopyX", 1], ["REVERSE", "Reverse", "ArrowLeftRight"], ["BREAKATPOINT", "Break@Pt", "SplitSquareHorizontal"]] },
    { title: "Katmanlar", tools: [["LAYMRG", "Layer Merge", "Merge", 1], ["LAYMCH", "Layer Match", "Replace"], ["COPYTOLAYER", "Copy to Layer", "Copy"]] },
    { title: "Metin", tools: [["ARCTEXT", "Arc Text", "Rainbow"], ["TCASE", "Case", "CaseUpper"], ["TCOUNT", "Number", "ListOrdered"], ["TXT2MTXT", "To MText", "Text"], ["TEXTEDIT", "Text Edit", "PencilLine", 1]] },
  ] },
  taslak: { label: "Taslak", panels: [
    { title: "Taslak", tools: [["SKETCHCLOSE", "Taslağı Bitir", "Check", 1], ["CONVERTEDGES", "Kenar Al", "SquareDashedMousePointer", 1], ["CONSTRUCTION", "Konstrüksiyon", "SeparatorVertical", 1]] },
    { title: "Çizim", tools: [["LINE", "Line", "Slash", 1], ["CIRCLE", "Circle", "Circle", 1], ["RECTANG", "Rectang", "Square", 1], ["ARC", "Arc", "Rainbow"], ["PLINE", "Polyline", "Waypoints"], ["POLYGON", "Polygon", "Hexagon"], ["ELLIPSE", "Ellipse", "Egg"], ["INK", "Mürekkep", "PenTool"], ["SPLINE", "Spline", "Spline"], ["POINT", "Point", "Dot"], ["SLOT", "Kanal", "Pill"], ["SKETCHTEXT", "Yazı", "Type"], ["TRIM", "Trim", "Scissors"], ["EXTEND", "Extend", "ArrowRightToLine"], ["FILLET", "Fillet", "CornerDownRight"], ["OFFSET", "Offset", "Layers2"], ["MIRROR", "Mirror", "FlipHorizontal2"], ["ARRAY", "Array", "LayoutGrid"]] },
    { title: "Ölçü", tools: [["DIM", "Ölçü Ver", "Ruler", 1], ["DIMRADIUS", "Yarıçap", "Radius"], ["DIMDIAMETER", "Çap", "Diameter"], ["DIMANGULAR", "Açı", "Triangle"], ["PARAMETERS", "Parametreler", "Variable", 1]] },
    { title: "Kısıtlar", tools: [["AUTOCONSTRAIN", "Kendiliğinden Bul", "Wand2", 1], ["GCCOINCIDENT", "Çakışık", "Dot"], ["GCHORIZONTAL", "Yatay", "Minus"], ["GCVERTICAL", "Düşey", "SeparatorVertical"], ["GCPARALLEL", "Paralel", "Pause"], ["GCPERPENDICULAR", "Dik", "CornerDownLeft"], ["GCTANGENT", "Teğet", "Rainbow"], ["GCEQUAL", "Eşit", "Equal"], ["GCCONCENTRIC", "Eş Merkezli", "CircleDot"], ["GCSYMMETRIC", "Simetrik", "FlipHorizontal2"], ["GCFIX", "Sabit", "Anchor"], ["CONSTRAINTINFER", "Çizerken Ekle", "Magnet"], ["DELCONSTRAINT", "Kısıtları Sil", "Trash2"]] },
    { title: "Katıya Geç", tools: [["EXTRUDE", "Extrude", "ArrowUpFromLine", 1], ["EXTRUDECUT", "Kes", "SquaresSubtract", 1], ["REVOLVE", "Revolve", "Rotate3d", 1]] },
  ] },
  "3b": { label: "3B Modelleme", d3: 1, panels: [
    { title: "Taslak", tools: [["SKETCH3D", "Taslak", "PencilRuler", 1], ["SKETCHEDIT", "Taslağı Düzenle", "PencilLine"], ["PLANE", "Düzlem", "SquareDashed"], ["PARAMETERS", "Parametreler", "Variable"], ["CONFIGS", "Çeşitler", "TableProperties"]] },
    { title: "Ekle", tools: [["EXTRUDE", "Extrude", "ArrowUpFromLine", 1], ["REVOLVE", "Revolve", "Rotate3d", 1], ["SWEEP", "Süpürme", "Spline"], ["LOFT", "Loft", "Combine"], ["RIB", "Nervür", "TriangleRight"], ["HELIX", "Helis", "Tornado"], ["SPRING", "Yay", "Activity"]] },
    { title: "Kes", tools: [["EXTRUDECUT", "Kes", "SquaresSubtract", 1], ["HOLE", "Delik", "CircleDot", 1], ["REVOLVECUT", "Dönel Kes", "Rotate3d"], ["SWEEPCUT", "Süpürerek Kes", "Spline"], ["LOFTCUT", "Loft Kes", "Combine"]] },
    { title: "Yüz", tools: [["MOVEFACE", "İt / Çek", "MoveUp", 1], ["DELETEFACE", "Yüzü Sil", "Eraser"]] },
    { title: "Biçim Ver", tools: [["FILLETEDGE", "Fillet", "CornerDownRight", 1], ["CHAMFEREDGE", "Pah", "TriangleRight"], ["SHELL", "Kabuk", "PackageOpen"], ["DRAFT", "Eğim", "Triangle"]] },
    { title: "Çoğalt", tools: [["LINEARPATTERN", "Doğrusal", "Grid2x2"], ["CIRCULARPATTERN", "Dairesel", "RotateCw"], ["MIRRORFEATURE", "Ayna", "FlipHorizontal2"], ["CURVEPATTERN", "Eğri Boyunca", "Waypoints"], ["POINTPATTERN", "Noktalara", "Grip"]] },
    { title: "Görünüm", tools: [["VSEDGES", "Kenarlı", "BoxSelect"], ["VSSHADED", "Gölgeli", "Sun"], ["VSWIRE", "Tel Kafes", "Grid3x3"], ["ISO", "İzometrik", "Axis3d"], ["SHOWPLANES", "Düzlemler", "Square"], ["MEASURE3D", "Ölç", "Ruler"], ["SECTION3D", "Kesit", "SquareSplitHorizontal"], ["MASSPROP", "Hacim", "Scale3d"]] },
    { title: "Çıktı", tools: [["EXPORTSTEP", "STEP (.stp)", "PackageCheck", 1], ["VIEWBASE", "Teknik Resim", "FileText"], ["EXPORTSTL", "STL", "Printer"]] },
    { title: "Hazır Katılar", tools: [["BOX", "Kutu", "Box"], ["CYLINDER", "Silindir", "Cylinder"], ["SPHERE", "Küre", "Globe"], ["CONE", "Koni", "Cone"], ["TORUS", "Torus", "Donut"], ["WEDGE", "Kama", "Triangle"]] },
    { title: "Gövde", tools: [["UNION", "Birleştir", "SquaresUnite"], ["SUBTRACT", "Çıkar", "SquaresSubtract"], ["INTERSECT", "Kesiştir", "SquaresIntersect"], ["MOVE3D", "Taşı", "Move3d"], ["ROTATE3D", "Döndür", "Rotate3d"], ["MIRROR3D", "Aynala", "FlipHorizontal2"], ["SPLITBODY", "Böl", "Scissors"], ["SCALEBODY", "Ölçekle", "Scaling"]] },
  ] },
  unsur: { label: "Unsurlar", d3: 1, panels: [
    { title: "Referans", tools: [["SKETCH3D", "Taslak", "PencilRuler", 1], ["PATH3D", "3B Çizgi", "Waypoints", 1], ["PLANE", "Düzlem", "SquareDashed"], ["REFAXIS", "Eksen", "MoveVertical"], ["HELIX", "Helis", "Tornado"]] },
    { title: "Biçim", tools: [["DOME", "Kubbe", "Egg", 1], ["WRAP", "Sarma", "ScrollText", 1], ["FLEX", "Esnet", "Tornado", 1], ["THREAD3D", "Diş", "Bolt", 1], ["RIB", "Nervür", "TriangleRight"], ["SHELL", "Kabuk", "PackageOpen"], ["DRAFT", "Eğim", "Triangle"]] },
    { title: "Plastik Parça", tools: [["MOUNTBOSS", "Vida Göbeği", "CircleDot", 1], ["LIP", "Dudak / Oluk", "PanelTop", 1]] },
    { title: "Çoğalt", tools: [["FILLPATTERN", "Doldur", "Hexagon", 1], ["LINEARPATTERN", "Doğrusal", "Grid2x2"], ["CIRCULARPATTERN", "Dairesel", "RotateCw"], ["MIRRORFEATURE", "Ayna", "FlipHorizontal2"], ["CURVEPATTERN", "Eğri Boyunca", "Waypoints"], ["POINTPATTERN", "Noktalara", "Grip"]] },
    { title: "Yüz ve Gövde", tools: [["SPLITLINE", "Ayırma Çizgisi", "SplitSquareHorizontal", 1], ["DELETEBODY", "Gövde Sil / Tut", "Trash2", 1], ["SPLITBODY", "Böl", "Scissors"], ["SCALEBODY", "Ölçekle", "Scaling"], ["DELETEFACE", "Yüzü Sil", "Eraser"], ["MOVEFACE", "İt / Çek", "MoveUp"]] },
  ] },
  yuzey: { label: "Yüzeyler", d3: 1, panels: [
    { title: "Taslak", tools: [["SKETCH3D", "Taslak", "PencilRuler", 1], ["PLANE", "Düzlem", "SquareDashed"], ["HELIX", "Helis", "Tornado"]] },
    { title: "Yüzey", tools: [["SURFEXTRUDE", "Uzat", "ArrowUpFromLine", 1], ["SURFREVOLVE", "Döndür", "Rotate3d", 1], ["SURFSWEEP", "Süpür", "Spline"], ["SURFLOFT", "Loft", "Combine"], ["SURFPATCH", "Yama", "Bandage"], ["SURFOFFSET", "Ötele", "Layers2"], ["SURFRULED", "Cetvel", "FoldVertical"], ["MIDSURFACE", "Orta Yüzey", "AlignCenterHorizontal"]] },
    { title: "Yüzeyi İşle", tools: [["SURFTRIM", "Kırp", "Scissors", 1], ["SURFEXTEND", "Büyüt", "MoveHorizontal", 1], ["SURFKNIT", "Dik", "Link", 1], ["THICKEN", "Kalınlaştır", "Layers", 1]] },
    { title: "Yüz", tools: [["REPLACEFACE", "Yüzü Değiştir", "Replace", 1], ["DELETEFACE", "Yüzü Sil", "Eraser"], ["MOVEFACE", "İt / Çek", "MoveUp"], ["SPLITLINE", "Ayırma Çizgisi", "SplitSquareHorizontal"]] },
    { title: "Parça", tools: [["CONFIGS", "Çeşitler", "TableProperties", 1], ["PARAMETERS", "Parametreler", "Variable"], ["MEASURE3D", "Ölç", "Ruler"], ["SECTION3D", "Kesit", "SquareSplitHorizontal"]] },
  ] },
  kalip: { label: "Kalıp Araçları", d3: 1, panels: [
    { title: "Denetle", tools: [["DRAFTANALYSIS", "Eğim", "TriangleRight", 1], ["UNDERCUTANALYSIS", "Ters Açı", "CornerDownLeft", 1], ["THICKNESSANALYSIS", "Et Kalınlığı", "Layers", 1]] },
    { title: "Parçayı Hazırla", tools: [["DRAFT", "Eğim Ver", "Triangle", 1], ["SCALEBODY", "Çekme Payı", "Scaling"], ["SPLITLINE", "Ayırma Çizgisi", "SplitSquareHorizontal"], ["FILLETEDGE", "Fillet", "CornerDownRight"]] },
    { title: "Kalıp", tools: [["MOLDSPLIT", "Kalıbı Böl", "Container", 1], ["MOLDCORE", "Maça", "BoxSelect", 1]] },
    { title: "Yüzey", tools: [["SURFRULED", "Cetvel Yüzey", "FoldVertical"], ["SURFPATCH", "Yama", "Bandage"], ["SURFOFFSET", "Ötele", "Layers2"], ["SURFTRIM", "Kırp", "Scissors"], ["SURFKNIT", "Dik", "Link"], ["PLANE", "Düzlem", "SquareDashed"]] },
    { title: "Göster", tools: [["MOVE3D", "Taşı", "Move3d", 1], ["SECTION3D", "Kesit", "SquareSplitHorizontal"], ["MEASURE3D", "Ölç", "Ruler"]] },
  ] },
  mesh: { label: "Mesh Modelleme", d3: 1, panels: [
    { title: "Oluştur", tools: [["IMPORT", "Dosya Aç", "FileInput", 1], ["MESHMAKE", "Gövdeden Mesh", "Boxes", 1]] },
    { title: "Hazırla", tools: [["MESHINFO", "Denetle", "ShieldCheck", 1], ["MESHREPAIR", "Onar", "Bandage", 1], ["MESHREDUCE", "Sadeleştir", "ChevronsDownUp"], ["MESHREFINE", "Sıklaştır", "Grid3x3"], ["MESHSMOOTH", "Yumuşat", "Waves"], ["MESHSCALE", "Ölçekle", "Scaling"]] },
    { title: "Biçimlendir", tools: [["MESHCUT", "Kes", "Scissors", 1], ["MESHTEXTURE", "Doku", "Grip", 1], ["MESHMERGE", "Birleştir", "Combine"], ["MESHPARTS", "Parçala", "Ungroup"], ["MOVE3D", "Taşı", "Move3d"], ["ROTATE3D", "Döndür", "Rotate3d"]] },
    { title: "Katıya Çevir", tools: [["MESHSECTION", "Kesit Taslağı", "PencilRuler", 1], ["MESHSOLID", "Katıya Çevir", "Box", 1]] },
    { title: "Çıktı", tools: [["EXPORTSTL", "STL", "FileOutput", 1]] },
  ] },
  dogrudan: { label: "Doğrudan Düzenleme", d3: 1, panels: [
    { title: "Yüz", tools: [["MOVEFACE", "İt / Çek", "MoveUp", 1], ["ROUNDSIZE", "Çap Değiştir", "Radius", 1], ["REPLACEFACE", "Yüz Değiştir", "Replace"], ["DELETEFACE", "Yüz Sil", "Eraser"], ["DELETEHOLE", "Delik Sil", "CircleOff", 1]] },
    { title: "Gövde", tools: [["MOVE3D", "Taşı", "Move3d", 1], ["COPYBODY", "Kopyala", "Copy", 1], ["ROTATE3D", "Döndür", "Rotate3d"], ["SCALEBODY", "Ölçekle", "Scaling"], ["MIRROR3D", "Ayna", "FlipHorizontal2"], ["DELETEBODY", "Gövde Sil", "Trash2"]] },
    { title: "Birleştir ve Böl", tools: [["UNION", "Birleştir", "Combine", 1], ["SUBTRACT", "Çıkar", "SquaresSubtract"], ["INTERSECT", "Kesişim", "SquaresIntersect"], ["SPLITBODY", "Böl", "SquareSplitHorizontal"], ["SPLITLINE", "Yüzü Böl", "SplitSquareHorizontal"]] },
    { title: "Kenar", tools: [["FILLETEDGE", "Fillet", "CornerDownRight", 1], ["CHAMFEREDGE", "Pah", "TriangleRight", 1]] },
  ] },
  mbd: { label: "MBD Ölçüler", d3: 1, panels: [
    { title: "Ölçü", tools: [["PMIAUTO", "Otomatik", "Wand2", 1], ["PMIDIM", "3B Ölçü", "Ruler", 1]] },
    { title: "Tolerans", tools: [["PMIDATUM", "Referans", "Triangle", 1], ["PMIGTOL", "Geometrik", "Frame", 1], ["PMIROUGH", "Yüzey", "Check", 1]] },
    { title: "Düzenle", tools: [["PMIEDIT", "Toleransı Değiştir", "PencilLine", 1], ["PMIDELETE", "Sil", "Trash2"], ["PMISHOW", "Göster / Gizle", "Eye"]] },
    { title: "Çıktı", tools: [["VIEWBASE", "Teknik Resim", "FileText", 1], ["MARKUP", "İşaretle", "Highlighter"]] },
  ] },
  goruntu: { label: "Görüntüleme Araçları", d3: 1, panels: [
    { title: "Görünüş", tools: [["VSREAL", "Gerçekçi", "Aperture", 1], ["APPEARANCE", "Malzeme ve Renk", "Palette", 1], ["SCENE", "Sahne ve Işık", "SunMedium", 1]] },
    { title: "Resim", tools: [["RENDER3D", "Resim Oluştur", "Camera", 1], ["IMAGE3D", "Görünüşü Kaydet", "Image", 1]] },
    { title: "Bakış", tools: [["ISO", "İzometrik", "Axis3d"], ["EXPLODEVIEW", "Patlat", "Expand"], ["SECTION3D", "Kesit", "SquareSplitHorizontal"], ["VSEDGES", "Kenarlı", "BoxSelect"], ["VSSHADED", "Gölgeli", "Sun"], ["VSWIRE", "Tel Kafes", "Grid3x3"]] },
  ] },
  isaret: { label: "İşaretleme", d3: 1, panels: [
    { title: "İşaretle", tools: [["MARKUP", "Yeni İşaretleme", "Highlighter", 1], ["MARKUPCLOSE", "Kapat", "X", 1]] },
    { title: "Bakış", tools: [["ISO", "İzometrik", "Axis3d", 1], ["-VIEWFRONT", "Ön", "Square"], ["-VIEWTOP", "Üst", "Square"], ["-VIEWRIGHT", "Sağ", "Square"], ["SECTION3D", "Kesit", "SquareSplitHorizontal"]] },
  ] },
  sac: { label: "Sac Levha", d3: 1, panels: [
    { title: "Taslak", tools: [["SKETCH3D", "Taslak", "PencilRuler", 1], ["SKETCHEDIT", "Taslağı Düzenle", "PencilLine"], ["PLANE", "Düzlem", "SquareDashed"]] },
    { title: "Sac", tools: [["SHEETBASE", "Sac Taban", "Square", 1], ["SHEETCONVERT", "Saca Çevir", "PackageOpen", 1], ["SHEETLOFT", "Loft Büküm", "Combine", 1]] },
    { title: "Bük", tools: [["SHEETFLANGE", "Kenar Bük", "CornerDownRight", 1], ["SHEETHEM", "Kıvır", "CornerLeftUp", 1], ["SHEETBEND", "Taslaktan Bük", "CornerRightUp", 1], ["SHEETJOG", "Basamak", "ChartNoAxesGantt", 1]] },
    { title: "Şekillendir", tools: [["SHEETFORM", "Şekillendirme", "Stamp", 1]] },
    { title: "Köşe ve Kesim", tools: [["SHEETCORNER", "Köşeyi Kapat", "SquareDashedBottom", 1], ["SHEETRELIEF", "Köşe Boşalt", "CircleDashed"], ["EXTRUDECUT", "Kes", "SquaresSubtract"], ["HOLE", "Delik", "CircleDot"], ["FILLETEDGE", "Köşe Yuvarla", "CornerDownRight"], ["CHAMFEREDGE", "Köşe Kır", "TriangleRight"], ["LINEARPATTERN", "Desen", "Grid2x2"], ["MIRRORFEATURE", "Ayna", "FlipHorizontal2"]] },
    { title: "Açınım", tools: [["SHEETFLAT", "Açınım", "Maximize", 1], ["VIEWBASE", "Teknik Resim", "FileText"], ["MEASURE3D", "Ölç", "Ruler"]] },
  ] },
  profil: { label: "Yapı ve Profil", d3: 1, panels: [
    { title: "İskelet", tools: [["SKETCH3D", "Taslak", "PencilRuler", 1], ["PATH3D", "3B Çizgi", "Waypoints"], ["PLANE", "Düzlem", "SquareDashed"], ["SKETCHEDIT", "Taslağı Düzenle", "PencilLine"]] },
    { title: "Profil", tools: [["PROFILE", "Hazır Profil", "Construction", 1], ["PROFILENEW", "Profil Oluştur", "PenTool", 1], ["PROFILESECTION", "Kesiti Çiz", "Shapes", 1]] },
    { title: "Yapı Sistemi", tools: [["PLACEPROFILE", "Ana Eleman", "Frame", 1], ["SECONDARYMEMBER", "Ara Eleman", "AlignVerticalSpaceAround", 1], ["BASEPLATE", "Bağlantı Levhası", "LayoutPanelTop", 1]] },
    { title: "Birleştir", tools: [["SURFTRIM", "Kırp", "Scissors", 1], ["ENDCAP", "Uç Kapağı", "PanelTop", 1], ["GUSSET", "Berkitme", "Triangle", 1], ["HOLE", "Delik", "CircleDot"], ["LINEARPATTERN", "Desen", "Grid2x2"], ["MIRRORFEATURE", "Ayna", "FlipHorizontal2"]] },
    { title: "Liste", tools: [["CUTLIST", "Kesim Listesi", "List", 1], ["VIEWBASE", "Teknik Resim", "FileText"], ["MEASURE3D", "Ölç", "Ruler"], ["CONFIGS", "Çeşitler", "TableProperties"]] },
  ] },
  cam: { label: "CAM", d3: 1, panels: [
    { title: "Hazırlık", tools: [["CAMMACHINE", "Tezgah", "Factory", 1], ["CAMSETUP", "Freze Bağlaması", "Box", 1], ["CAMTURN", "Torna Bağlaması", "Cylinder", 1], ["CAMTILT", "Eğik Düzlem", "Rotate3d"], ["CAMTOOLS", "Takımlar", "Wrench"], ["CAMAXIS", "Takım Yönü", "Axis3d"], ["CAMAVOID", "Yasak Bölge", "Ban"]] },
    { title: "Plan", tools: [["CAMFEATURES", "Özellikleri Tanı", "ScanSearch", 1], ["CAMPLAN", "İşlem Planı", "ListChecks", 1], ["CAMPATHS", "Takım Yolları", "Route", 1]] },
    { title: "Tolerans (TBM)", tools: [["CAMTBMLIST", "Tolerans Tanı", "Diff"], ["CAMTBM", "Toleranslı Plan", "Target"], ["CAMTBMSET", "Aralıklar", "Settings2"]] },
    { title: "Çıktı", tools: [["CAMSIM", "Simülasyon", "Play", 1], ["CAMPOST", "Program (G-kodu)", "FileCode2", 1], ["CAMSTEP", "Adım Adım", "StepForward"], ["CAMSHEET", "Ayar Sayfası", "ClipboardList"], ["CAMREAD", "Mazatrol Aç", "FileSearch"]] },
    { title: "Frezeleme", tools: [["CAMFACE", "Alın", "PanelTop"], ["CAMROUGH", "Kaba", "Layers"], ["CAMPOCKET", "Cep", "SquareDashedBottom"], ["CAMCONTOUR", "Kontur", "Spline"], ["CAMENGRAVE", "Çizgi İzle", "PenTool"], ["CAMCHAMFER", "Pah", "TriangleRight"], ["CAMPARALLEL", "Paralel Yüzey", "AlignJustify"], ["CAMWATERLINE", "Sabit Z", "Waves"]] },
    { title: "Delik", tools: [["CAMSPOT", "Punta", "Dot"], ["CAMDRILL", "Delme", "CircleDot"], ["CAMTAP", "Kılavuz", "Tornado"], ["CAMREAM", "Rayba", "Circle"], ["CAMBORE", "Bara", "CircleDashed"], ["CAMHELIX", "Helisel", "Tornado"], ["CAMTHREADMILL", "Diş Frezeleme", "Tornado"]] },
    { title: "Tornalama", tools: [["CAMTFACE", "Alın", "PanelRight"], ["CAMTROUGH", "Kaba", "Layers"], ["CAMTFINISH", "Finiş", "Spline"], ["CAMTDRILL", "Delme", "CircleDot"], ["CAMTBORE", "Delik Kaba", "Layers2"], ["CAMTBOREFIN", "Delik Finiş", "Circle"], ["CAMGROOVE", "Kanal", "AlignVerticalSpaceAround"], ["CAMTHREAD", "Diş", "Tornado"], ["CAMPARTOFF", "Kesme", "Scissors"]] },
  ] },
  hesapla: { label: "Hesapla", d3: 1, panels: [
    { title: "Ölç", tools: [["MEASURE3D", "Ölç", "Ruler", 1], ["MASSPROP", "Kütle", "Scale3d", 1], ["SECTIONPROP", "Kesit Özellikleri", "Sigma", 1], ["SECTION3D", "Kesit Görünüşü", "SquareSplitHorizontal"], ["SENSOR", "Algılayıcı", "BellRing"], ["PARAMETERS", "Parametreler", "Variable"]] },
    { title: "Denetle", tools: [["CHECK3D", "Katı Denetimi", "ShieldCheck", 1], ["SYMMETRYCHECK", "Simetri", "FlipHorizontal2"], ["COMPAREBODIES", "Karşılaştır", "Diff"], ["DFMCHECK", "Üretilebilirlik", "Wrench"], ["INTERFERE", "Girişim", "TriangleAlert"], ["FEATURETIMES", "Süreler", "Timer"]] },
    { title: "Yüzey", tools: [["CURVATUREANALYSIS", "Eğrilik", "Rainbow", 1], ["ZEBRA", "Zebra", "AlignJustify", 1], ["DEVIATIONANALYSIS", "Sapma", "Triangle", 1]] },
    { title: "Kalıp ve Döküm", tools: [["THICKNESSANALYSIS", "Et Kalınlığı", "Layers", 1], ["DRAFTANALYSIS", "Eğim", "TriangleRight", 1], ["UNDERCUTANALYSIS", "Ters Açı", "CornerDownLeft", 1]] },
    { title: "Tasarım", tools: [["DESIGNSTUDY", "Tasarım Çalışması", "FlaskConical", 1], ["COSTING", "Maliyet ve Çevre", "Coins", 1], ["CONFIGS", "Çeşitler", "TableProperties"]] },
  ] },
  montaj: { label: "Montaj", d3: 1, panels: [
    { title: "Parça", tools: [["INSERTPART", "Parça Ekle", "PackagePlus", 1], ["NEWPART", "Yeni Parça", "Package", 1], ["EDITPART", "Parçayı Aç", "PackageOpen"], ["CLOSEPART", "Montaja Dön", "Undo2"], ["ASSEMBLY", "Montaja Çevir", "Boxes"]] },
    { title: "Yerleştir", tools: [["MATE", "İlişki", "Link2", 1], ["DRAGPART", "Sürükle", "Hand", 1], ["MOVE3D", "Taşı", "Move3d"], ["ROTATE3D", "Döndür", "Rotate3d"], ["FIXCOMPONENT", "Sabitle", "Anchor"], ["COMPONENTPATTERN", "Desen", "Grid2x2"], ["COMPONENTMIRROR", "Aynala", "FlipHorizontal2"]] },
    { title: "Denetle", tools: [["INTERFERE", "Girişim", "TriangleAlert", 1], ["MEASURE3D", "Ölç", "Ruler"], ["SECTION3D", "Kesit", "SquareSplitHorizontal"], ["ASMLIST", "Parça Sayıları", "List"]] },
    { title: "Görünüm", tools: [["EXPLODEVIEW", "Patlat", "Expand", 1], ["VSEDGES", "Kenarlı", "BoxSelect"], ["VSWIRE", "Tel Kafes", "Grid3x3"], ["ISO", "İzometrik", "Axis3d"]] },
    { title: "Çıktı", tools: [["EXPORTSTEP", "STEP (.stp)", "PackageCheck", 1], ["VIEWBASE", "Teknik Resim", "FileText"]] },
  ] },
  sim: { label: "Simülasyon", d3: 1, panels: [
    { title: "Analiz", tools: [["SIMNEW", "Yeni Analiz", "FlaskConical", 1], ["SIMMATERIAL", "Malzeme", "Layers", 1], ["SIMCOPY", "Kopyala", "Copy"]] },
    { title: "Mesnetler", tools: [["SIMFIXED", "Ankastre", "Anchor", 1], ["SIMSLIDER", "Kızak / Simetri", "MoveHorizontal"], ["SIMHINGE", "Menteşe", "CircleDot"], ["SIMDISP", "Yer Değiştirme", "MoveDiagonal"], ["SIMSPRING", "Yaylı", "Tally4"]] },
    { title: "Yükler", tools: [["SIMFORCE", "Kuvvet", "ArrowDown", 1], ["SIMPRESSURE", "Basınç", "ArrowDownToLine", 1], ["SIMTORQUE", "Tork", "RotateCw"], ["SIMREMOTE", "Uzak Yük", "Crosshair"], ["SIMBEARING", "Yatak Yükü", "CircleArrowDown"], ["SIMGRAVITY", "Yer Çekimi", "ArrowBigDownDash"], ["SIMSPIN", "Merkezkaç", "Fan"], ["SIMTEMP", "Sıcaklık", "ThermometerSun"], ["SIMMASS", "Kütle", "Weight"]] },
    { title: "Isı", tools: [["SIMTFIX", "Sabit Sıcaklık", "Thermometer"], ["SIMCONV", "Taşınım", "Wind"], ["SIMGLOW", "Işınım", "Sun"], ["SIMFLUX", "Isı Akısı", "Flame"], ["SIMPOWER", "Isı Gücü", "Zap"]] },
    { title: "Bağlantı ve Ağ", tools: [["SIMCONTACT", "Temas", "Link2", 1], ["SIMMESH", "Ağı Gör", "Grid3x3", 1], ["SIMREFINE", "Yerel Ağ", "Grip"]] },
    { title: "Hesap", tools: [["SIMRUN", "Çöz", "Play", 1], ["SIMSTOP", "Durdur", "CircleStop"]] },
    { title: "Sonuç", tools: [["SIMSHOW", "Göster / Kapat", "ChartColumnBig", 1], ["SIMANIM", "Canlandır", "Film"], ["SIMPROBE", "Değer Oku", "Pipette"], ["SECTION3D", "Kesit", "SquareSplitHorizontal"], ["SIMREPORT", "Rapor", "FileText", 1]] },
  ] },
  hazirlik: { label: "Analiz Hazırlığı", d3: 1, panels: [
    { title: "Denetle", tools: [["CAECHECK", "Geometri Denetimi", "ShieldCheck", 1], ["INTERFERE", "Girişim", "TriangleAlert", 1], ["MEASURE3D", "Ölç", "Ruler"], ["MASSPROP", "Hacim", "Scale3d"], ["SECTION3D", "Kesit", "SquareSplitHorizontal"]] },
    { title: "Sadeleştir", tools: [["CAESMALL", "Küçük Delik ve Kavis", "Sparkles", 1], ["DELETEFACE", "Yüzü Sil", "Eraser", 1], ["CONFIGS", "Çeşitler", "TableProperties"]] },
    { title: "Böl ve Birleştir", tools: [["SPLITFACE", "Yüzü Böl", "SquareSplitVertical", 1], ["SPLITBODY", "Gövdeyi Böl", "Scissors", 1], ["UNION", "Birleştir", "SquaresUnite"], ["SUBTRACT", "Çıkar", "SquaresSubtract"], ["SKETCH3D", "Taslak", "PencilRuler"], ["PLANE", "Düzlem", "SquareDashed"]] },
    { title: "Yüzey", tools: [["SURFPATCH", "Yama", "Bandage"], ["SURFKNIT", "Dik", "Link"], ["THICKEN", "Kalınlaştır", "Layers"]] },
    { title: "Analize Geç", tools: [["SIMMATERIAL", "Malzeme", "Layers", 1], ["SIMMESH", "Ağı Gör", "Grid3x3", 1], ["SIMNEW", "Yeni Analiz", "FlaskConical", 1]] },
  ] },
};

export const PALETTE_2D = [["LINE", "Line (L)", "Slash"], ["PLINE", "Polyline (PL)", "Waypoints"], ["XLINE", "XLine (XL)", "MoveDiagonal"], ["POLYGON", "Polygon (POL)", "Hexagon"], ["RECTANG", "Rectangle (REC)", "Square"], ["ARC", "Arc (A)", "Rainbow"], ["CIRCLE", "Circle (C)", "Circle"], ["REVCLOUD", "Revcloud", "Cloud"], ["SPLINE", "Spline (SPL)", "Spline"], ["ELLIPSE", "Ellipse (EL)", "Egg"], ["INSERT", "Insert Block (I)", "PackagePlus"], ["BLOCK", "Make Block (B)", "Package"], ["POINT", "Point (PO)", "Dot"], ["HATCH", "Hatch (H)", "Hash"], ["BOUNDARY", "Boundary (BO)", "SquareDashedBottom"], ["TABLE", "Table (TB)", "Table"], ["MTEXT", "Multiline Text (T)", "Type"], "-", ["ZE", "Zoom Extents", "Maximize"], ["ZOOMIN", "Zoom In", "ZoomIn"], ["ZOOMOUT", "Zoom Out", "ZoomOut"]];
export const PALETTE_MODIFY = [["ERASE", "Erase (E)", "Eraser"], ["COPY", "Copy (CO)", "Copy"], ["MIRROR", "Mirror (MI)", "FlipHorizontal2"], ["OFFSET", "Offset (O)", "Layers2"], ["ARRAY", "Array (AR)", "LayoutGrid"], ["MOVE", "Move (M)", "Move"], ["ROTATE", "Rotate (RO)", "RotateCw"], ["SCALE", "Scale (SC)", "Scaling"], ["STRETCH", "Stretch (S)", "StretchHorizontal"], ["LENGTHEN", "Lengthen (LEN)", "MoveHorizontal"], ["TRIM", "Trim (TR)", "Scissors"], ["EXTEND", "Extend (EX)", "ArrowRightToLine"], ["BREAKATPOINT", "Break at Point", "SplitSquareHorizontal"], ["BREAK", "Break (BR)", "Unlink"], ["JOIN", "Join (J)", "Link"], ["CHAMFER", "Chamfer (CHA)", "TriangleRight"], ["FILLET", "Fillet (F)", "CornerDownRight"], ["EXPLODE", "Explode (X)", "Bomb"], "-", ["DIMLINEAR", "Linear Dim", "Ruler"], ["DIMRADIUS", "Radius Dim", "Radius"], ["MATCHPROP", "Match Properties (MA)", "Paintbrush"]];
export const PALETTE_3D = [["SKETCH3D", "Taslak", "PencilRuler"], ["EXTRUDE", "Extrude", "ArrowUpFromLine"], ["EXTRUDECUT", "Kes", "SquaresSubtract"], ["REVOLVE", "Revolve", "Rotate3d"], ["HOLE", "Delik", "CircleDot"], ["FILLETEDGE", "Fillet", "CornerDownRight"], ["MEASURE3D", "Ölç", "Ruler"], "-", ["BOX", "Kutu", "Box"], ["CYLINDER", "Silindir", "Cylinder"], ["SPHERE", "Küre", "Globe"], "-", ["UNION", "Union", "SquaresUnite"], ["SUBTRACT", "Subtract", "SquaresSubtract"], "-", ["EXPORTSTEP", "STEP Dışa Aktar", "PackageCheck"]];

// Tabs that are not shown until they are switched on or one of their commands is used
export const TABS_OFF = new Set(["kalip", "mesh", "dogrudan", "mbd", "isaret", "murekkep", "goruntu"]);
