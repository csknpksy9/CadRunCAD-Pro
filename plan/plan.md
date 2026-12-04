# OpenCAD Pro: Web CAD Studio + Minimal Native Sürüm

Tarayıcıda çalışan, AutoCAD menü düzenini izleyen bir 2B çizim ve 3B katı modelleme programı.
Pek çok CAD dosya biçimini açar; ana çıktısı STEP (.stp) dosyasıdır. Yanında DXF ve STL de dışa aktarılır. Aynı çekirdeği kullanan sade bir masaüstü (native) sürümü de kaynak kod olarak hazırlanır.

## Kimler için
- AutoCAD'e alışkın olup ücretsiz, tarayıcıdan açılan bir CAD aracı arayan mühendislik öğrencileri ve teknikerler
- 2B çizimden 3B parça çıkarıp bunu SolidWorks, Fusion, CATIA veya FreeCAD'e STEP olarak aktarmak isteyen tasarımcılar
- Parçayı 3B yazıcıya (STL) ya da CNC/lazer kesime (DXF) gönderecek atölyeler

## Temel özellikler ve deneyim

### 2B çizim (AutoCAD ile aynı menü düzeni)
- **Üst menüler:** Dosya, Düzen, Görünüm, Ekle, Biçim, Araçlar, Çiz, Ölçü, Değiştir, Yardım. Ayrıca Giriş / Ekle / Açıklama / 3B şerit sekmeleri bulunur.
- **Çiz:** Line, Polyline, Circle (merkez-yarıçap, 2P, 3P, TTR), Arc (3 nokta ve diğer yöntemler), Rectangle, Polygon, Ellipse, Spline, Point, Hatch, Text/MText, XLine.
- **Değiştir:** Move, Copy, Rotate, Scale, Mirror, Erase, Offset, Trim, Extend, Fillet, Chamfer, Array (dikdörtgen/polar), Explode, Join, Break, Stretch.
- **Ölçü:** Doğrusal, hizalı, yarıçap, çap, açı ve kılavuz çizgisi (leader).
- **Katmanlar:** Renk, çizgi tipi, açma/kapama, kilitleme.
- **Komut satırı:** AutoCAD komut adları ve kısa yolları (L, C, TR, EX, O, F…), Enter ile komutu tekrarlama, Esc ile iptal.
- **Yardımcılar:** F3 OSNAP (uç, orta, merkez, kesişim, dik, teğet noktaları), F7 GRID, F8 ORTHO, F10 POLAR, koordinat girişi (mutlak, göreli @, kutupsal <).
- **Diğer:** Undo/Redo, Zoom/Pan/Zoom Extents, özellikler paneli.

### 3B modelleme (katı modelleme araçları)
- **Taban:** 2B profilden veya taslak düzleminden (sketch) başlanır.
- **Katı oluşturma:** Extrude, Revolve, Sweep, Loft, Shell, Fillet, Chamfer, Draft (eğim), Hole (delik).
- **Hazır gövdeler:** Kutu, silindir, küre, koni, torus, kama.
- **Boolean:** Union, Subtract, Intersect.
- **Desen ve düzenleme:** Doğrusal/dairesel desen, ayna, taşıma ve döndürme (3B gizmo).
- **Ölçme:** Kesit alma, mesafe ve hacim ölçümü.
- **Görünüm:** ViewCube; tel kafes, gölgeli ve kenarlı gölgeli modlar; standart görünüşler (üst, ön, sağ, izometrik).
- **Model ağacı:** Özellikler tarihçesiyle; bir özelliği seçip ölçüsünü değiştirmek modeli yeniden oluşturur.

### Dosyalar
- **Dışa aktarma (ana çıktı):** STEP (.stp / .step) katı model. Gerçek B-rep geometri olarak yazılır, mesh değildir; diğer CAD programlarında katı olarak açılır.
- **Ayrıca dışa aktarma:** DXF (2B çizimler) ve STL (3B baskı için).
- **İçe aktarma:**
  - 3B: STEP/STP, IGES/IGS, BREP, STL, OBJ, 3MF, GLTF/GLB, PLY
  - 2B: DXF, SVG
- **Kayıt:**
  - Giriş yapmadan: proje tarayıcıda saklanır, dosya olarak indirilir.
  - Google ile giriş yapan kullanıcılar: projelerini buluta kaydeder, "Projelerim" listesinden açar. Herkes yalnızca kendi projelerini görür.

### Native (masaüstü) sürüm, minimum kapsam
- Mevcut C++20 / Qt 6 / OpenCASCADE iskeleti (CMake + vcpkg) genişletilir.
- **Ana pencere:** AutoCAD tarzı menü çubuğu, 3B görünüm alanı ve komut satırı.
- **Komutlar:** Line, Circle, Rectangle; Extrude, Revolve; kutu ve silindir; Union, Subtract.
- **Dosya:** STEP içe ve dışa aktarma, ayrıca STL dışa aktarma.
- **Teslim:** Kaynak kod, derleme talimatı ve birim testleri web uygulamasındaki "/native" sayfasında görüntülenir ve ZIP olarak indirilir.

## Kullanıcı akışı
1. Uygulama doğrudan çizim ekranında açılır.
2. Kullanıcı komut satırından veya menülerden 2B profil çizer; OSNAP ve ORTHO ile hassas çalışır.
3. 3B sekmesine geçer, profili Extrude/Revolve ile katıya dönüştürür; fillet, delik, boolean gibi işlemlerle parçayı tamamlar.
4. İsterse var olan bir STEP/IGES/STL dosyasını açıp üzerinde çalışır.
5. Dosya → Dışa Aktar → STEP (.stp) ile parçayı indirir; gerekirse DXF veya STL de alır.
6. Giriş yaptıysa projeyi kaydeder ve sonra "Projelerim" listesinden açar.

## UI/UX hissi
AutoCAD'e benzer koyu çalışma ortamı:
- **Düzen:** Üstte menü ve şerit, solda araç paleti, sağda özellikler ve model ağacı, altta komut satırı ve durum çubuğu (OSNAP, GRID, ORTHO düğmeleri).
- **Çalışma alanı:** Siyah çizim alanı, ince renkli çizgiler, belirgin imleç artısı.
- **Hedef:** Hızlı ve klavye öncelikli çalışma; masaüstü ekranlar için tasarlanır (tablet ikinci planda).

## Uygulama aşamaları
- **Aşama 1 (MVP, şimdi):**
  - AutoCAD menü düzeniyle tam 2B çizim/değiştirme/ölçü/katman seti ve komut satırı
  - 3B: Extrude, Revolve, hazır gövdeler, Boolean, Fillet/Chamfer, Hole
  - STEP dışa aktarma; STEP/IGES/STL/OBJ içe aktarma; DXF ve STL dışa aktarma
  - Google ile isteğe bağlı giriş ve proje kaydetme
  - Native kaynak kodun minimum sürümü
- **Aşama 2:** Sweep, Loft, Shell, Draft, desenler, model ağacında geriye dönüp ölçü düzenleme, kesit ve ölçme araçları, 3MF/GLTF/PLY/SVG içe aktarma.
- **Aşama 3:**
  - Montaj (birden çok parça ve bağlantı kısıtları)
  - 3B modelden teknik resim (görünüş ve ölçü) üretimi
  - Makine elemanları hesap laboratuvarıyla bağlantı (hesaplanan mil, dişli ve benzeri parçaları OpenCAD'de açmak)
  - Native sürümün genişletilmesi

## Varsayımlar
- **"Bütün dosya uzantıları":** Açık ve yaygın biçimler kapsanır (STEP, IGES, BREP, STL, OBJ, 3MF, GLTF, PLY, DXF, SVG). Ticari kapalı biçimler (DWG, SLDPRT, IPT, CATPart, F3D) lisanslı kütüphaneler gerektirdiği için kapsam dışıdır; bu dosyalar önce kendi programlarında STEP'e çevrilmelidir.
- **Mesh dosyalarından STEP:** STL/OBJ gibi mesh dosyaları açılıp görüntülenebilir. STEP'e aktarıldıklarında yüzey parçalarından oluşan bir gövde olarak yazılırlar; düzgün katı geometri elde edilemez.
- **Kayıt:** Giriş isteğe bağlıdır; programı herkes kayıt olmadan kullanabilir, kaydetme için Google ile giriş yapılır (iki seçenek birlikte sunulur).
- **"Yalnızca STP" ile diğer biçimler:** Bu seçim diğer biçimlerle birlikte işaretlendiği için STP ana çıktı kabul edildi, DXF/STL/içe aktarma da eklendi.
- **Kapsam:** Mevcut OpenCAD Pro web uygulamasının kodu yok; görülebilen arayüz (2B araçlar, Extrude/Revolve, komut satırı, /native sayfası) temel alınarak sıfırdan yeniden kurulur. Makine elemanları hesap laboratuvarı bu planın dışındadır.
- **Native sürüm:** Bu ortamda derlenip çalıştırılamaz. Kod yazılır ve indirilebilir; kullanıcı kendi bilgisayarında derler. Bu yüzden masaüstünde çalıştığı burada doğrulanamaz.
- **Ölçüler ve dil:** Birim milimetredir. Arayüz Türkçedir; komut adları AutoCAD'deki İngilizce adlarıyla da çalışır.
