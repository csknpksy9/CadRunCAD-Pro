# Özellikler ve sınırları

Bu sayfa her bölümün ne yaptığını, neyle denendiğini ve neyi yapmadığını ayrıntılı anlatır. Kısa tanıtım için [ana sayfaya](../README.md), adım adım kullanım için [eğitim kitabına](../frontend/public/manual/cadrun-tr.pdf) bakın.

- [Arayüz dili](#arayüz-dili)
- [Telefon ve tablet](#telefon-ve-tablet)
- [Dosya türleri](#dosya-türleri)
- [Ölçülendirme](#ölçülendirme)
- [Analiz](#analiz)
- [Makine elemanları](#makine-elemanları)
- [Sac metal kalıpları](#sac-metal-kalıpları)

## Arayüz dili

- Türkçe, İngilizce ve Almanca. Dil başlangıç ekranından, Görünüm > Dil menüsünden, alttaki dil düğmesinden ya da `DIL` (`LANGUAGE`) komutuyla seçilir; hemen uygulanır ve hatırlanır
- Menüler, komut soruları, iletiler, hesap ve analiz raporları seçilen dildedir. Yeni kurulan otomatik teknik resimlerin yazıları ve parça listeleri de o dilde yazılır; önceden kurulmuş resimlerin yazıları olduğu gibi kalır, antet etiketleri dile uyar
- Komutların Türkçe ve İngilizce adları her dilde çalışır. İngilizcede sayılar ekranda noktayla gösterilir, kutulara nokta ya da virgülle yazılabilir
- Hazır metinli G-kodu açıklamaları, hesaptan kurulan gövdelerin STEP dosyasına yazılan adları, kurulum programının ve masaüstü pencerelerinin birkaç iletisi Türkçedir

## Hata günlüğü

- Masaüstü programı komutları, hata iletilerini ve motorun hatalarını `cadrun-gunluk.txt` dosyasına yazar. Yeri: Windows'ta `%LOCALAPPDATA%\CADRUN\gunluk`, Mac'te `~/Library/Application Support/CADRUN/gunluk`, Linux'ta `~/.local/share/CADRUN/gunluk`. Dosya 1 MB'ı geçince bir öncekiyle birlikte en çok iki dosya tutulur. Telefonda ve tarayıcıda günlük programın kendi deposundadır.
- Program bir hata yüzünden aniden kapanırsa motorun o anda nerede olduğu sonraki açılışta günlüğe eklenir.
- **Yardım > Sorun Bildir** (`REPORT`, `SORUNBILDIR`) günlüğün tamamını gösterir, dosya olarak kaydeder ya da kopyalar. Program günlüğü kendiliğinden hiçbir yere göndermez.
- Dosya, parça, katman ve kullanıcı adları, klasörler, ölçüler ve çizimin içeriği günlüğe yazılmaz; yerlerinde `…` durur. Açık çizimdeki nesne, model adımı, gövde ve sekme sayıları yazılır.
- Kod: `desktop/journal.py`, `frontend/src/cad/journal.js`, `frontend/src/i18n/hide.js`.

## Telefon ve tablet

- Android ve iOS sürümleri tek bir ortak yapıdan çıkar: masaüstündeki arayüz ve aynı 3B motoru, cihazın içinde. Bilgisayar ya da internet gerekmez; Android paketinin internet izni yoktur
- Bir parmak çizer, seçer ve 3B'de döndürür; iki parmak kaydırır ve yakınlaştırır. Komut satırında klavye yerine Tamam ve Vazgeç düğmeleri vardır. Telefon ve tabletin yerleşimi parmağa göredir: tek üst çubuk, tek satırda büyük araç düğmeleri, açılır özellik paneli. Seçilen nesnenin altında sil, taşı, kopyala, döndür, aynala ve ölçekle düğmeleri çıkar
- Dosyalar sistemin kendi penceresinden seçilir ya da başka bir programdan paylaşılır veya "CADRUN ile aç" denerek açılır. Açılamayan dosyanın nedeni ekranda yazar. SolidWorks, CATIA, NX, Parasolid ve öteki biçimleri okuyan program cihazın içindedir
- Projeler cihazın Belgeler > CADRUN klasörüne kaydedilir; PDF, STEP gibi çıktılar paylaşma penceresiyle istenen yere gönderilir
- **Denenen:** paket, sanal bir telefonda (Android 16), iOS programı sanal bir iPhone ve iPad'de açılıp parça çizme, kaydetme ve 11.898 elemanlık analiz ağıyla denenir. Motorun testleri cihazdaki derlemesiyle de çalıştırıldı. Gerçek telefon ve tabletlerde henüz denenmedi
- **Sınırlar:** Motor yaklaşık 1 GB bellek kullanır; açılışta hazır olması cihaza göre 10 saniye ile bir dakika sürer. Analiz sürerken 3B motoru başka işe bakmaz; büyük montaj ve ince ağlar bilgisayarın işidir

## Dosya türleri

| | Açar | Kaydeder |
| --- | --- | --- |
| 2B | CADRUN (eski KADRAN ve OCAD), DWG, DXF, DWT, DWS, yedekler (BAK, SV$), PDF, AI (PDF uyumlu), SVG, PLT/HPGL, nokta listesi (CSV, TXT, XYZ), PNG/JPG/BMP/GIF/WebP | CADRUN, DWG ve DWT (2000-2018), DXF (R12-2018), PDF, SVG, PLT, PNG |
| 3B | STEP (parça ve montaj), IGES, BREP, FreeCAD (FCStd) | STEP, IGES, BREP |
| Başka programların 3B dosyaları | SolidWorks (SLDPRT, SLDASM), CATIA V5 (CATPart, CATProduct), NX (PRT), Parasolid (X_T, X_B), PTC Creo (PRT, ASM), Inventor, Solid Edge, Rhino, ACIS, Fusion (F3D), SketchUp, Shapr3D, Alibre, IronCAD, Creo View (PVZ) | |
| Başka programların teknik resimleri | SolidWorks (SLDDRW), son kaydedilen görüntüsüyle; SolidWorks pafta şablonu (SLDDRT) | |
| Üçgen ağ | STL, 3MF, OBJ, PLY, GLTF/GLB, AMF, DAE, FBX, 3DS, WRL, VTK, OFF | STL, 3MF, OBJ, PLY, GLB, USD (.usda) |

Başka programların dosyaları üreticilerin yayımlamadığı biçimlerdir; [cadmpeg](https://crates.io/crates/cadmpeg) ile okunur ve her dosya açılmayabilir. Ölçülü katılar gelir, komut geçmişi (ağaç) gelmez.

- GLB ve USD (`backend/scenefile.py`) sunum, web ve görselleştirme içindir. Montaj ağacı, parça adları ve yerleri, gövde ve yüz renkleri, malzemenin parlaklığı ve saydamlığı yazılır; aynı parça dosyada bir kez durur, yuvarlak yüzeyler pürüzsüz görünür. Ahşap ve fırça deseni gibi dokular yazılmaz.
- Gerçek dosyalarla denenenler: SolidWorks montajları ve bir çizim, NX parçaları, CATIA parçaları ve montajları, Parasolid metin dosyaları (X_T). X_B yalnız üretilmiş deneme dosyalarıyla denendi. Solid Edge ve ACIS denenmedi.
- Okuyucunun eksik bıraktığı yüzeyleri `backend/native_mend.py` tamamlar. Yalnız çevresinden hesaplanan yüzey varsa program bunu açılışta söyler. Yüzeyleri okunan ama birleştirilemeyen CATIA parçalarını `backend/native_display.py`, dosyadaki görüntü üçgenlerinden yararlanarak katıya çevirir.
- PTC Creo parçaları ve montajları açılır, `parca.prt.1`, `montaj.asm.3` gibi sonu numaralı adlarla da; aynı dosyanın birkaç kaydı birlikte seçilirse en yenisi alınır. Yalın parçalar ölçüsünde kapalı katı olarak gelir. Serbest biçimli yüzeyi ve yuvarlatması çok olan parçalarda yüzeyler eksik kalabilir; program bunu açılışta söyler. ZIP'te Creo dosyalarının yanında STEP varsa o açılır. Gerçek parça ve montajlarla denendi. Creo çizimi (DRW) okunmaz.
- NX'in eski biçimdeki (NX 6 dolayı) parçaları bütün gövdeleriyle, montajları parçaların yerleriyle açılır. Parçada malzeme yazmıyorsa ve yanındaki sonlu eleman modelinde (`.fem`) yazıyorsa malzeme oradan alınır; `.fem` dosyasını parçayla birlikte seçin ya da aynı ZIP'te bırakın. Çok yeni ya da çok eski sürümlerde bazı bilgiler okunamayabilir; program bunu açılışta söyler.
- SolidWorks parçasında gizlenmiş yardımcı yüzeyler getirilmez, sayısı açılışta yazar. Dosyanın tarif etmediği yüzeyler çevresindeki kenarlardan hesaplanır; hesaplanan yüzey varsa program bunu söyler, ölçü almadan önce kontrol edin.
- Montaj kaydedildikten sonra başına bir ek getirilerek adı değiştirilmiş parça dosyaları tanınır; hangi dosyanın hangisinin yerine kullanıldığı açılışta yazar.
- Parasolid metin dosyaları (X_T) 2003'ten bugüne birçok sürümden, büyük kalıplarla da denendi. Çok büyük dosyalar birkaç dakika sürebilir.
- Inventor (IPT, IAM), Rhino (3DM), SketchUp (SKP) ve Fusion (F3D) gerçek parça ve kalıplarla denendi; yanlarındaki STEP ve STL ile aynı ölçü ve hacimde açıldılar. Inventor çizimi (IDW) ve sunumu (IPN) okunmaz.
- SketchUp ve Fusion'da gizlenmiş gruplar ve gövdeler getirilmez; program kaç tane olduğunu söyler. Büyük Fusion kalıpları bir dakika kadar sürebilir.
- Tek bir yüzeyi eksik okunan parçada `backend/native_close.py` o yüzeyi dosyadaki tanımından koyar; tanımı yoksa yalnızca çevresi tek bir düzlem, silindir ya da koni bırakıyorsa ve parça böylece kapanıyorsa.
- Shapr3D, Alibre, IronCAD ve Creo View dosyaları elde örnek olmadığı için denenmedi.
- Yüzey modeli olarak kaydedilmiş bir STEP'te bozuk bir yüzey grubu varsa o grup atlanır, geri kalanı açılır ve program bunu söyler.
- CATIA montajının (CATProduct) düzeni dört örnekten çözüldü; başka sürümlerin montajları açılmayabilir. O zaman STEP olarak alınmalıdır.
- Montajın parçaları ayrı dosyalardaysa montajla birlikte seçilmeli ya da hepsi bir ZIP'e konmalıdır.
- Dosyası gelmeyen parçanın adı standart bir parçayı söylüyorsa (kutu profil, boru, köşebent, lama, mil, IPE ve benzeri haddeli profil, bilyalı rulman) açılıştan sonra çizilmesi önerilir. Hiçbir şey kendiliğinden çizilmez: listede kesiti, boyu ve boy yönünü düzeltip onaylarsınız, parça montajdaki yerine konur ve adında "(tahmini)" yazar. Delik ve kesimler adda yazmadığı için çizilmez; boy yönü de yazmaz, Z varsayılır. 72 ve 73 serisi rulmanlar dış ölçüleriyle doğrudur, içleri sabit bilyalı rulman gibi çizilir. Pencereyi yeniden açan komut: `MISSINGPARTS` (Montaj menüsü). Yerleri SolidWorks, Inventor, CATIA, NX ve Creo montajlarından okunur.
- Birlikte açılan ya da pencereye bırakılan dosyaların her biri kendi sekmesinde açılır; montaj, kendi parçalarıyla tek sekmede kalır. Klasör de bırakılabilir. Modelleri tek sayfada toplamak için **İçe Aktar** kullanılır.
- SolidWorks parçasına yazılmış ölçü, tolerans, referans ve geometrik toleranslar (`backend/swpmi.py`) ait oldukları yüzeylere bağlanır, modelin üzerinde görünür ve teknik resme gelir. Yüzeyi bulunamayanlar Parça Bilgileri'nde yazı olarak durur. Bir gerçek parçayla denendi.
- SolidWorks çizimi (`backend/swdrw.py`), SolidWorks'te son kaydedildiği andaki görüntüsüyle açılır: görünüşlerin görünen ve gizli çizgileri, ölçüler, notlar, kaynak işaretleri ve antet ayrı katmanlara gelir. Kâğıt ölçüsündedir; ölçüler çizgi ve yazıdır, modele bağlı değildir. Düzeni 2024 sürümünden tek bir örnekten çözüldü; 2014 ve öncesinin farklı dosya kabı da okunur, ama o sürümlerden gerçek bir çizimle denenmedi. Çizgileri okunamayan çizimin yerine dosyadaki küçük resim gelir.
- Programla birlikte beş genel pafta gelir: ANSI A, B, C, D ve E. Logo ve firma adı alanı boştur, kendi logonuz ve firma adınızla dolar. İzdüşüm simgesi seçtiğiniz izdüşüme göre çizilir, sabit yazılar arayüz diline uyar. Genel tolerans satırları ±0,5°, ±0,1 ve ±0,05 ile başlar; antet bilgilerinden değiştirilir ve sonraki resimlerde hatırlanır.
- SolidWorks pafta şablonu (SLDDRT), Teknik Resim ve Sayfa Yapısı pencerelerindeki **Pafta şablonu** satırından eklenir; birkaç dosya birden seçilebilir. Çerçeve, antet, logo çizgileri, yazılar ve kâğıt ölçüsü alınır. Şablondaki bağlı alanlar (tanım, parça no, malzeme, ağırlık, revizyon, tasarım, onay, tarih, ölçek, sayfa) CADRUN'ın antet bilgileriyle dolar, tanınmayan alanlar kendi adıyla sorulur. Ağırlık başlığı birimini söylüyorsa, örneğin "AĞIRLIK(gr)", değer o birimde yazılır. İzdüşüm simgesi okunabiliyorsa görünüşlerin düzeni ona göre seçilir. Şablonlar yalnızca o bilgisayarda saklanır; şablonu kullanan çizim onu yanında taşır. Düzeni SolidWorks 2018 şablonlarından çözüldü; şablonun içine gömülmüş resimler alınmaz.
- SolidWorks parçaları 2011, 2016, 2024 ve 2026 sürümlerinden gerçek dosyalarla denendi. Okuyucunun tanımadığı bir sürümde katı, dosyanın içindeki Parasolid verisinden alınır ve program bunu söyler.
- Açılmayanlar: CATIA çizimleri (CATDrawing). Bunlar STEP, DWG ya da DXF olarak alınmalıdır.

## 3B modelde kesit

3B sekmelerindeki **Kesit** düğmesi (`SECTION3D`) modelin görüntüsünü açar; modelin kendisi değişmez. Türü soldaki panelden değiştirilir:

| Tür | Komut | Ne yapar |
| --- | --- | --- |
| Tam | `SECTION3DFULL` | Bir düzlemle boydan boya keser |
| Yarım | `SECTION3DHALF` | Bir çeyreği açar, öbür yan dışarıdan görünür |
| Köşe | `SECTION3DCORNER` | Üç düzlemle bir köşeyi çıkarır (yalnız 3B) |
| Kademeli | `SECTION3DSTEP` | Tıklanan deliklerin hepsinden basamaklı geçer |
| Döndürülmüş | `SECTION3DALIGNED` | Ortadaki eksenden ve açılı duran bir delikten geçer |
| Kısmi | `SECTION3DLOCAL` | Dikdörtgen veya daire biçimli bir bölgeyi istenen derinliğe kadar açar |
| Profil | `SECTION3DSLICE` | Yalnız kesilen yerdeki ince dilimi gösterir |

- Düzlem Sağ, Ön, Üst, herhangi bir referans düzlemi veya düz yüz olabilir; kaydırılır, iki yönde eğilir, ters çevrilir. **Delikten geçir** (`SECTIONPASS`) kesiti tıklanan deliğin veya milin ekseninden geçirir.
- Kesilen yüzler taranır, komşu parçaların taraması farklıdır. **Kesilmeyecekler** (`SECTIONWHOLE`) mil ve cıvata gibi gövdeleri bütün bırakır.
- **Kaydet** (`SECTIONSAVE`) kesiti dosyayla birlikte saklar. **Teknik Resme Aktar** (`SECTIONTODRAWING`) aynı kesiti paftaya görünüş olarak koyar.
- Sınırlar: analiz sonuçlarında yalnız tam kesit vardır. 40'tan çok gövdede tarama ortaktır ve kısmi kesitin yan duvarları doldurulmaz.

## Ölçülendirme

**Hızlı Ölçü** (`QDIM`) seçilen görünüşü ya da 2B şekli tek seferde ölçülendirir; ölçü çizgileri ve yazılar üst üste binmez.

- Eşit pahlar ve kavisler tek ölçüyle, sayılarıyla yazılır: 2× 1×45°, 3× R1. Düz 2B çizimde bu ölçünün değeri değişince eşit olanların hepsi değişir.
- Milde eksene dik ölçülünce çaplar gelir. Kama yuvasının boyu, en yakın kademeye uzaklığı, genişliği ve tabanından karşı yüze ölçüsü de yazılır. Uçları açık kama yuvaları tanınmaz.
- Kesit görünüşünde deliklerin eksen aralıkları, çapları ve havşa derinlikleri gelir. Eşit delikler modelden sayılarak tek ölçüyle yazılır: 4× Ø9. Döner parçada iç ve dış çaplar, karşılıklı deliklerde delik çemberi yazılır; yarım kesitte iç çapın ölçü çizgisi ekseni biraz geçer ve tek okludur.
- Ara ölçüler zincir olarak yazılınca toplam boy en dışta, yardımcı ölçü olarak parantez içindedir: (140). İzometrik gibi eğik görünüşler ölçülendirilmez.
- Pahlar yatay ya da dikey bir kenarla ona dik bir kenar arasındaysa tanınır; eğik duran pahlar için **Pah Ölçüsü** (`DIMCHAMFER`) kullanılır.

### Delik ölçüsü ve geometrik tolerans tek okta

Bir deliğin adedi, çapı ve boyut toleransı üstte, geometrik tolerans çerçevesi hemen altında yazılır; ikisi deliğe tek okla bağlıdır ve birlikte taşınır. Diş notlarında da aynıdır. Çerçevenin altına referans üçgeni takılabilir.

- Yeni paftalarda ve **Yere Göre Tolerans** komutunda bu kendiliğinden olur. Yüzeyin biçimini anlatan toleranslar (dairesellik, salgı gibi) kendi oklarında kalır, çünkü çapın altında eksen için sayılırlar.
- **Toleransları Topla** (`TOLERANCETIDY`) eski paftalardaki ayrı çerçeveleri ölçülerinin altına alır ve delik ölçülerini birbirini kesmeyecek biçimde yeniden yerleştirir.
- **Geometrik Tolerans** verirken ok yerine bir ölçünün yazısına tıklanırsa çerçeve onun altına yazılır. **Ölçüye Bağla** (`TOLERANCEATTACH`) ve **Ölçüden Ayır** (`TOLERANCEDETACH`) aynı işi sonradan yapar. Çerçeveye çift tıklamak değerlerini açar.

### Genel tolerans tablosu

**Tolerans Tablosu** (`GENTOL`) paftaya genel toleransları koyar. Satırlar ISO 2768-1 sınıfından (f, m, c, v) doldurulur; geometrik tolerans ve yüzey satırları öneridir. Her grup, unsur ve değer değiştirilebilir, satır eklenir, silinir ve taşınır. "⌓ 0,5 A B C" gibi bir değer çerçeveye, "Ra 3,2" yüzey işaretine döner. Girilen değerler sonraki tablolar için saklanabilir. Uzun tablo yan yana bölümlere ayrılabilir.

### Eğik kenarı ölçme

**Akıllı Ölçü** (`DIM`) eğik bir çizgiyi imlecin yerine göre ölçer: çizginin üstünde ya da altında yatay, sağında ya da solunda dikey, çizginin yanında paralel boy gelir. Yönü sabitlemek için komut satırından Yatay (H), Dikey (V) ya da Paralel (A) seçilir. 2B çizimde ve taslakta değer değişince uç yalnız ölçülen yönde gider.

### Ölçüleri ve çerçeveleri taşıma

- Ölçü, geometrik tolerans çerçevesi, referans, kılavuz çizgili not ve yazı, fareyle basılı tutup sürüklenerek taşınır (tablette parmağı kısa süre basılı tutarak). Gösterdiği yer değişmez, kılavuz çizgisi deliğe bağlı kalır. Birkaçı seçiliyse birlikte gider, Esc vazgeçer.
- Doğrusal ölçü çizgisine dik sürüklenince ölçü çizgisi, çizgi boyunca sürüklenince yalnız yazısı kayar.
- Seçili çerçevede iki tutamak vardır: biri gösterdiği noktayı, öteki çerçeveyi taşır.
- Yeni yer çizimle kaydedilir ve görünüşler yenilenince korunur.
- Oklar dairenin içine ya da ölçü çizgisine sığmıyorsa dıştan gösterilir.

### Kesit görünüşleri

Teknik Resim sekmesindeki **Kesit** düğmesinin listesinde yedi tür vardır. Kesit, çizgisinin üzerinde durduğu görünüşe bağlıdır ve modelle birlikte yenilenir.

| Tür | Komut | Nasıl seçilir |
| --- | --- | --- |
| Tam Kesit | `SECTIONVIEW` | Kesit çizgisinin iki ucu, kesitin yeri |
| Yarım Kesit | `SECTIONHALF` | Simetri ekseninde bir nokta, açılacak yarı, kesitin yeri |
| Kademeli Kesit | `SECTIONSTEP` | Geçeceği noktalar (örneğin delik merkezleri), Enter, kesitin yeri |
| Döndürülmüş Kesit | `SECTIONALIGNED` | Köşe (parçanın ekseni), duran kolun ucu, döndürülen kolun ucu, kesitin yeri |
| Kısmi Kesit | `SECTIONLOCAL` | Görünüşün üzerinde sınır noktaları, Enter, başka bir görünüşte derinlik |
| Profil Kesiti | `SECTIONSLICE` | Çizginin iki ucu, kesitin yeri; yalnız kesilen yüzey çizilir |
| Çeyrek Kesit | `SECTIONQUARTER` | İzometrik görünüşün yeri |

- Kesit çizgisi tutamaçlarından taşınınca **Güncelle** (`VIEWUPDATE`) kesiti yeni yerinden alır.
- **Kesit Ayarları** (`SECTIONEDIT`): görünüşün adı, yalnız kesilen yüzey, 180° çevirme ve montajda kesilmeden bırakılacak parçalar (cıvata, mil, pim). Kısmi kesit buradan kaldırılır.
- Sınırlar: bir görünüşte tek kısmi kesit olur. Döndürülmüş kesitte kolların arası en az 90° olmalıdır. Tek gövdenin içindeki kaburga kesilmeden bırakılamaz.

### 3B modelin ölçü ve toleransları teknik resimde

3B modele verilen ölçü, boyut toleransı, geometrik tolerans, referans, yüzey pürüzlülüğü, kaynak sembolü ve notlar yeni teknik resme kendiliğinden gelir; her biri kendisini gösteren görünüşe yerleşir.

- Model değişince pafta açıldığında bunlar da yenilenir. Elle taşınan ya da toleransı elle değiştirilen ölçü öyle kalır, silinen geri gelmez. **Modelden Al** (`MODELITEMS`) hepsini, silinenleri de yeniden getirir.
- Parça Bilgileri'ndeki notlar "Notlar" listesi olarak paftaya yazılır. Dosyadan okunan notlar da buna girer.
- Dişler metrikle sınırlı değildir: M, G, Rp, Rc, R, NPT, UNC, UNF, UNEF, BSW, BSF, Tr ve Pg ölçüleri listeden seçilir ya da adıyla yazılır (`HOLE`, `THREAD3D`, `STUD`, `ADVANCEDHOLE`, 2B'de `THREAD`). Paftada diş ISO 6410'a göre ince çizgiyle ve "G 3/8", "4× M8 × 16 / Ø6,8 × 20" gibi notuyla çizilir. Diş bilgisi taşımayan dosyalarda (STEP gibi) `THREAD3D` seçilen yüzün çapına uyan dişleri önerir. Konik dişler (Rc, R, NPT) modelde 1:16 konikliğiyle gerçek diş olarak açılabilir; paftada diş çizgisi eğik çizilir, tornada koni yüzeyle birlikte işlenir, kılavuza sığmayan büyük konik ve trapez iç dişler diş frezesiyle planlanır. Boy boş bırakılırsa konik diş ölçü düzlemini üç hatve geçer.
- **Yere Göre Tolerans** seçilen yüze uyan geometrik toleransları referanslarıyla önerir: 3B'de `PMIGTOLAUTO`, modelden yapılmış paftada ve düz 2B çizimde `TOLERANCEAUTO`. Düz 2B çizimde parça çizgilerden okunur: boydan boya eksen çizgisi olan görünüş mil sayılır, daireler delik, çizgiler kenar sayılır. Değerler ölçünün tolerans derecesinden hesaplanan öneridir, işe göre denetlenmelidir.
- **Yüzeye Not** (`PMINOTE`) ve **Kaynak** (`PMIWELD`) modele işaret koyar, **Parça Notu** (`PARTNOTE`) genel not ekler.
- Hiçbir görünüşte görünmeyen ölçüler sayılarıyla bildirilir; uygun görünüş ya da kesit eklenince gelirler. İzometrik ve detay görünüşlere ölçü gelmez.

### Bütün parçaların teknik resmi tek komutla

**Parça Resimleri** (`PARTDRAWINGS`; Montaj, Kalıp Araçları ve Teknik Resim sekmeleri) açık montajdaki ya da kalıptaki her parça için ayrı bir pafta hazırlar. Programda kurulan ve dosyadan açılan montajlarda çalışır.

- Listeden parça seçilir. Aynı parça bir kez çizilir, adedi paftaya yazılır. Cıvata, pim, yatak gibi standart parçalar başta seçili değildir, istenirse eklenir.
- Görünüşler, kâğıt boyu ve ölçek parçaya göre seçilir. Dönel parçada çaplar, kademe boyları, pahlar ve kama kanalı kesiti; prizmatik parçada toplam ölçüler, kademeler, cepler, yuvarlatmalar ve delik yazıları gelir. Çok delikli plakada deliklere harf verilir, yerleri bir tabloya yazılır. Modele verilmiş ölçü, tolerans ve notlar otomatik ölçünün yerine geçer.
- Antette parça adı, malzeme, ağırlık ve pafta bilgileri dolar. Pafta şablonu, izdüşüm, hazırlayan ve logo bir kez seçilir.
- Çizim sürerken ilerleme görünür ve durdurulabilir; biten paftalar kalır. Sonuç tek PDF, ayrı PDF dosyaları (ZIP) ya da çizimde açık paftalar olarak alınır.
- Komut yeniden çalıştırılınca pafta yenilenir; antete elle yazılanlar ve sonradan eklenen nesneler korunur. Elle hazırlanmış paftalara dokunulmaz.
- Sınırlar: ölçüler yalnız şekilden okunur, imalattan önce kontrol edilmelidir. Serbest yüzeyler ölçülmez, paftaya "3B modele göredir" notu yazılır. Dosyada malzeme yoksa malzeme ve ağırlık boş kalır. Tolerans, modelde verilmediyse yalnız genel tolerans olarak yazılır.

### Ölçüden standart özellik tanıma

Dışarıdan açılan bir parçada yalnız şekil vardır, neyin ne için yapıldığı yazmaz. **Standartları Bul** (`STANDARDS`, 3B Ölçü menüsü) ölçüleri standart tablolarla karşılaştırır ve uyan yerleri liste halinde önerir. Katı dosya açılınca kaç yer bulunduğu komut satırında, teknik resim penceresinde de yazar.

- Tanınanlar: silindir başlı (ISO 4762) ve havşa başlı (ISO 10642) cıvata yuvaları, geçiş delikleri (ISO 273), segman kanalları (DIN 471 ve DIN 472), O-ring kanalları, kama yuvaları (DIN 6885), rulman oturan mil ve yuva yüzeyleri.
- Dişler: delikte matkap çapından, milde dış çaptan. Dişin yanında çıkış kanalı (DIN 76) varsa hatve kanalın çapından ve genişliğinden okunur; kanalın dibi diş olarak önerilmez. Hatve kesin çıkmıyorsa bu yazılır ve o çaptaki dişler listeden seçilir. Omuz dibindeki boşaltma kanalı DIN 509 adıyla (E0,6×0,3 gibi) tanınır.
- Adına tıklanan önerinin yeri modelde renklenir. Birden çok olasılık varsa listeden seçilir. Az kesin olanlar ayrı ve işaretsiz durur.
- Hiçbir şey onaysız yazılmaz. **Seçilenleri ekle** denince ölçüsü, toleransı ve notu modele, oradan teknik resme gelir ve geri alınabilir. Çarpıyla kapatılan öneri o dosyada bir daha çıkmaz.
- Öneriler yalnız ölçüye bakar, parçanın görevini bilmez; tolerans yaygın değerdir, tasarımcı denetlemelidir. O-ring kesiti kanalın derinliğinden yaklaşık bulunur. Punta delikleri ve eğik delikteki yuvalar tanınmaz. Montajda her parça kendi dosyasında incelenir.
- **Resimdeki Ölçüler** (`DRAWINGSIZES`, 3B Ölçü menüsü): dosyada tolerans yoksa program bunu açılışta söyler ve tahmin yazmaz. Pencere parçanın bütün çaplarını, deliklerini ve toplam boylarını sıralar; teknik resimde yazan değer karşısına yazılır: `H7`, `±0,1`, `+0,02/-0,01` ya da diş için `M8×1`. Yazılanlar modele, oradan teknik resme ve işlem planına gider. Diğer uzunluklar aynı pencereden 3B ölçü ile, konum ve salgı gibi şekil toleransları geometrik tolerans ile verilir.

## Analiz

**Simülasyon** sekmesi 3B parçayı veya montajı sonlu elemanlarla (on düğümlü dörtyüzlü, ince parçalarda istenirse kabuk, profil çerçevelerinde kiriş) çözer:

- Statik dayanım: yer değiştirme, gerilme, emniyet katsayısı, mesnet tepkileri, montajda yapışık, sürtünmesiz veya sürtünmeli temas
- Statik dayanımda istenirse kalıcı şekil değiştirme (akma eğrisi, yük kalkınca kalan şekil) ve büyük yer değiştirme
- Kiriş: Yapı ve Profil sekmesiyle kurulan çerçeveler profillerinin kesitiyle çözülür; her eleman için eksenel kuvvet, kesme, eğilme, burulma, gerilme ve emniyet, ayrıca doğal frekans ve burkulma
- Cıvata: seçilen deliklerden geçen, önce sıkılan sonra yüklenen cıvatalar (M3 ile M48 arası, 4.6 ile 12.9 arası ve paslanmaz sınıflar, somunlu ya da dişli delik); ön yük, ayrılma, sürtünmeyle taşınan yük ve cıvata emniyeti
- Kauçuk gibi çok uzayan malzemeler: Shore A sertliğinden, hazır katsayılardan (Mooney-Rivlin, Yeoh) ya da çekme deneyinin noktalarından
- Düşürme ve çarpma: sert zemine çarpan parçada zamana göre gerilme, çarpma kuvveti, kalıcı ezilme, geri sıçrama
- Doğal frekans, titreşen yük, burkulma, yorulma, kalıcı ve zamana bağlı ısı, ısıl gerilme
- Kalıp dolumu (plastik enjeksiyon): yolluk girişi modelde tıklanır, plastik listeden seçilir ya da değerleri girilir; eriyiğin adım adım ilerleyişi, dolum süresi, girişte gereken basınç, kalıbı açan kuvvet, cephe sıcaklığı, donan kalınlık, birleşme izleri, hava sıkışabilecek yerler, eksik kalan bölge ve parçanın her yerinin kalıptan çıkarılabilecek kadar soğuduğu an bulunur. Yolluğun boyu ve çapı girilirse orada kaybolan basınç ve giden plastik de hesaplanır
- Metal döküm (kum kalıp, kokil, basınçlı döküm): alüminyum alaşımları başta olmak üzere 12 hazır alaşım ya da kendi değerleriniz. Metalin yer çekimi ve hızıyla kalıba akışı, sıcaklığı ve hızı adım adım görülür; soğuk birleşme beklenen yerler, kapanan hava, girişteki hız (0,5 m/s sınırıyla), katılaşma süresi, beslenemeyen sıcak noktalar ve çekinti boşluğunun en büyük hacmi bulunur. Düşey yolluğun yüksekliği ve taban çapı verilirse hız, debi, dolum süresi ve yolluğun aşağı doğru daralan çapları hesaplanır
- İç akış: parçanın içinden geçen su, hidrolik yağ, hava veya değerleri girilen başka bir akışkan. Deliğin çevresindeki yüz tıklanır, program içerideki boşluğu kendisi bulur; girişte debi, hız ya da basınç verilir, birden çok giriş ve çıkış olabilir. Basınç kaybı, kayıp katsayısı, Kv, her ağzın debisi ve hızı, akış çizgileri, orta kesitte hız ve basınç, duvardaki basınç bulunur. Kapatılmamış bir delik varsa söylenir
- Sonuçta renkli görünüm, şekil büyütme, canlandırma, kesit, değer okuma ve HTML rapor

Hesabın kapsamı (kullanmadan önce bilinmesi iyi olur):

- Temasta yüzeylerin birbiri üstünde az kaydığı kabul edilir ve başta değen yüzler hesaba girer.
- Kabuk hesabı, et kalınlığı her yerde aynı olan tek gövdeler içindir: statik dayanım, doğal frekans ve burkulma. Kalıcı şekil değiştirme ve büyük yer değiştirme katı elemanlarla hesaplanır.
- Düşürmede zemin düz, sert ve sürtünmesizdir, parça eksenlerden biri yönünde düşer. Malzemenin hızlı yüklemede sertleşmesi ve kopma hesaba girmez.
- Kiriş hesabı küçük yer değiştirme ve elastik malzeme içindir. Değen profiller tam kaynaklı sayılır, levhalar rijittir. Kirişin yana dönerek burkulması ve ince kesit duvarlarının yerel burkulması hesaplanmaz.
- Cıvata statik dayanımda hesaba girer. Gövdesi deliğin duvarına dayanmaz sayılır; dişlerin sıyrılması ve cıvata yorulması ayrıca denetlenmelidir.
- Kauçukta sönüm, zamanla gevşeme ve ilk yüklemelerdeki yumuşama hesaba girmez. Yalnızca sertlik verilirse davranış yaklaşıktır; büyük uzamalarda çekme deneyinin noktalarını girin.
- Kalıp dolumu ince duvarlı parçalar içindir: duvar boyunca akış, kalınlık boyunca sıcaklık, donma ve kaymayla ısınma hesaplanır. Soğuma, bütün kalıp yüzeyi aynı sıcaklıkta sayılarak bulunur; soğutma kanallarının yeri hesaba girmez. Yolluk yuvarlak ve eşit kollu sayılır. Ütüleme, girişin donma anı ve her yerin katılaşırken taşıdığı basınç bulunur. Çekme ve çarpılma ABS, PS ve PC ile değerleri girilen plastikler için hesaplanır; çarpılma yalnız çekmenin yerden yere farkından doğar, kalıp yarılarının sıcaklık farkı ve köşelerin kapanması katılmaz. Çökmenin derinliği, girişteki daralma ve memedeki kayıplar, elyaf yönü ve sıkışan havanın basıncı hesaba girmez. Hazır plastikler (ABS, PP, %40 talklı PP, PS, PMMA, PBT, PC, POM, HDPE, cam elyaflı PA6 ve PA66) örnek türlerdir; PC çok akıcı bir optik türdür; aynı adlı başka bir türün akıcılığı belirgin farklı olabilir. Küçük deliklerin arkasındaki kısa birleşme izleri kaba ağda görünmeyebilir.
- Metal dökümde parça küplere bölünür; küpten ince ayrıntılar kaybolur. Havanın karşı basıncı, yolluk ve filtredeki kayıplar, maçanın ve iç köşelerin fazladan ısınması, katılaşırken metalin çekilmesi ve tane yapısı hesaba girmez. Çekinti hacmi üst sınırdır. Kalıba ısı geçişi kaplamaya ve basınca göre çok değişir; hazır değer yaygın değerdir, katılaşma süresini doğrudan etkiler. Basınçlı dökümde metalin püskürerek girmesi ve tutma basıncının beslemesi hesaplanmaz.
- İç akışta boşluk küplere bölünür, sürekli ve sıkışmayan akış çözülür (çalkantılı akışta k-ε modeli ve duvar yasası). Düz boruda kayıp bilinen yasaya orta ağda %10 kadar yakındır; kaba ağda %20'ye yakın düşük çıkabilir. Dirsek, daralma ve genişlemede bilinen değerlerden %30 kadar sapabilir, dar delikli plakada yaklaşık %25 düşüktür. Isı geçişi, zamanla değişen akış, sıkışan hava, kavitasyonun kendisi ve parçanın esnemesi hesaba girmez; kavitasyon ve yüksek hava hızı yalnız uyarı olarak bildirilir (`test_passage.py`).
- Hazır malzemelerin çoğunda değerin kaynağı yazar (çelik, alüminyum ve kauçuk üreticilerinin bilgi föyleri); pirinç, bakır, titanyum, naylon, ABS, PLA ve betonda tipik değerler vardır. Kendi malzemenizin sertifikasındaki değerleri girebilirsiniz.
- Sonuçlar, elle hesaplanabilen örneklerle otomatik testlerde karşılaştırılır (`backend/tests/test_simulate.py`, `test_nonlinear.py`, `test_beams.py`, `test_bolts.py`). Analiz programlarının sınandığı üç NAFEMS örneğinde (LE1, LE10, FV2) fark %1,5'in altındadır (`test_benchmarks.py`). Ticari bir programla yan yana karşılaştırma henüz yapılmadı. Kalıp dolumu, elle hesaplanan akışlarda %6'nın altında farkla, ölçülmüş bir polipropilen gözünde ise 23 MPa ölçüme karşı 22,5 ile 23,5 MPa arası sonuç verdi (`test_filling.py`). Çok ince (0,5 mm) bir gözde yayımlanmış akış boyları hesaplananın yaklaşık yarısıdır; 1 mm'nin altındaki duvarlarda sonuca temkinli yaklaşın. Metal dökümde katılaşma süresi formüllerle %8'in, yıkılan sıvı sütununun ilerleyişi yayımlanmış deneyle %12'nin altında farkla uyuşur (`test_casting.py`); gerçek bir döküm denemesiyle henüz karşılaştırılmadı. Her analiz programında olduğu gibi, sonuç tasarım onayının yerini tutmaz.

**Analiz Hazırlığı** sekmesi geometriyi denetler, küçük delik ve kavisleri ayıklar, yük bölgesi için yüzleri böler.

## Üretim (CAM)

- **Boydan boya açıklıklar:** tabanı olmayan pencereler (boru cidarındaki açıklık, plakadaki kesik) yönüyle birlikte bulunur, boşaltılır ve duvarları finiş edilir. İki karşı duvarda da açıklık varsa her biri kendi yanından işlenir. Duvarları aynı yöne bakmayan, açılı açıklıklar tanınmaz.
- **Eksen dışı delikler:** canlı takımlı tornada ve çok görevli tezgahta alındaki deliklerin silindirik havşası, konik havşası ve dişi aynı bağlamada, bir Frezeleme yönünde planlanır. B ekseni olmayan tezgahta diş kılavuz yerine diş frezesiyle açılır; Y ekseni olmayan tezgahta çevredeki silindirik havşa ve dişler plana girmez ve program bunu söyler.
- **Simülasyon** talaş kaldırmayı bütün işlemlerde gösterir: tornalama, frezeleme, alın kanalı, eksen dışı delik, alttan kesme, döner eksen ve 5 eksen. Hızlı hareketin malzemeye girmesini, torna kaleminin gövdesinin parçaya ve aynaya çarpmasını denetler. Ayna, ham parçanın arka ucunda sayılır. Freze takımlarında sap ve tutucu yalnızca "Tutucudan çıkma" yazılıysa denetlenir; seçilen bağlama (mengene, çene, pabuç, ayna ayağı) görünür ve denetlenir, tezgahın kendisi modelde yoktur. Parça her yönden gerçek biçimiyle görünür; tornada **Kesit görünüm** düğmesi içini görmek için bir çeyreğini açar.
- **İkinci bağlama** (Bağlama > İkinci Bağlama Öner): eldeki bağlamalarda hiçbir takımın ulaşamadığı yüzeyler bulunur, parçanın nasıl çevrileceği ve neyle tutulacağı seçenek olarak sunulur. Seçilince bağlama sıfır noktasıyla eklenir ve yalnızca kalan işlemler planlanır; gerekirse üçüncüsü önerilir. Her bağlamanın kendi programı olur, simülasyon öncekilerin bıraktığı parçayla başlar.
- **Bağlama şekli:** mengene, biçimli yumuşak çene, yuvalı plaka, tabla ve pabuç, V yatağı, vakum, mıknatıs, ayna ayağı, pens, malafa. Tornada ham çubuk parçanın arkasından tutulur, arada kesme kalemi için 5 mm kalır; arkadaki pay buna göre kendiliğinden ayarlanır. Uygun olanlar sıralanır; takım yolu bağlamaya değerse işlem işaretlenir ve program yazılmaz. Aynı anda 5 eksen ve döner eksen yollarında, tornada da canlı takım işlemlerinde takımın bağlamaya çarpması denetlenmez.
- **Büyük ve yüksek parçalar:** Mengenenin almadığı parça tabla üstünde yandan sıkılır (bir yanda dayama, öbür yanda sıkma elemanları, altında altlıklar) ya da çift mengeneye, mıknatısa, vakuma bağlanır. Mengenenizin açıklığını Bağlama Şekli penceresine yazın; yazılmazsa 200 mm sayılır. Yüksek ve ince parça köşebente iki köprüyle sıkılır. Biçimi düz olmayan büyük parça için iki parçalı bağlama kalıbı çizilir: sabit yarım tablaya cıvatalanır, hareketli yarım yandan itilir. Ham parçanın ilk bağlamasını İşlem Planı kendisi seçer, altta gereken payı bırakır ve takımın çarptığı bağlamayı atlar.
- **Sıkma kuvveti** en zorlu işlemin kesme kuvvetinden, emniyet 2,5 ve sürtünme 0,19 ile kaba olarak hesaplanır. Mengene 30 kN, ayna 40 kN, bir yandan sıkma elemanı 12 kN sayılır; bağlama kalıbı penceresinde değiştirilir. İnce parçanın ezilmesi ve esnemesi ayrıca Esneme hesabında bulunur.
- **Bağlama kalıbı:** parçaya özel çene, plaka ya da ayna ayağı parçanın biçiminden çizilir; 3B montajı, cıvata ve pabuçları, parça listesi ve teknik resmi çıkar. Aparatın gövdeleri CAM'de iş parçası sayılmaz. Cıvata aralıkları yaygın değerlerdir, kendi mengene ya da aynanıza göre düzeltin.
- **Dosya adları** parçadan gelir: G-kodu, Mazatrol dosyası ve ayar sayfası dosyanın adıyla, o yoksa Parça Bilgileri'ndeki parça numarasıyla kaydedilir. Adsız bir çizimde kaydetmeden önce parça adı sorulur.
- **Toleranslı boylar:** tornada omuzlar ve boylar da çaplar gibi toleranslarının ortasına işlenir.
- **Kendiliğinden ikinci bağlama:** İşlem Planı, plandan sonra hangi yüzeylerin işlenmediğine bakar. Kalan yüzeylere parça çevrilince ulaşılıyorsa ikinci bağlamayı tutma şekliyle birlikte ekler ve planlar (en çok dört bağlama). Panelde ve ayar sayfasında iki bağlama arasında DURAK uyarısı çıkar. G-kodunda iki bağlama tek programdadır: takım uzaklaşır, mil durur, program M00 ile bekler; operatör parçayı çevirip bağlar, yeni sıfırı ölçer ve çevrimi başlatır. Mazatrol çıktısında her bağlama ayrı programdır, program sonu duruş yerine geçer. Parça zaten iki bağlama istiyorsa ya da aynaya yakın en az üç yüzey frezelenecekse, aynadan 50 mm'ye kadar olan ve parçanın arka yarısında kalan frezelemeler ikinci bağlamaya bırakılır. Böylece takım ayaklara yaklaşmaz, parça da ilk bağlamada aynanın önünde dolu kalır. Bir yüzey ancak ikinci bağlamada takım ona ulaşıyorsa ve ayaklar onu örtmüyorsa taşınır. 50 mm ve üç yüzey programın kabulüdür. İşlemler panelindeki kutu kapatılırsa ikinci bağlama eklenmez.
- **Kısa süre, sağlam takım:** Torna parçasında ön uçtan çok uzun takım isteyen delik ve cepler, karşı uçtan kısa takımla işlenebiliyorsa ikinci bağlamaya bırakılır. Ağzı geniş, dibi dar delikler Ø40'a kadar takma uçlu matkap ve kalın delik barasıyla açılır; yalnız dar kısım küçük takıma kalır. Freze yalnız malzeme olan yerde dolaşır: tornalanmış ya da başka takımın boşalttığı yerlere girmez, turlar arasında yeniden dalmaz. Dar köşe yüzünden ince takım isteyen cebi önce kalın takımlar boşaltır ("Ön boşaltma"). Karşılıklı uzun açıklıklar iki yandan yarı yarıya işlenir. Frezeli tornada her bağlamanın sırası şudur: bütün kaba tornalama ve frezeleme, sonra bütün finişler, en son kesme. Mazatrol çıktısında geniş delik tek barayla anlatılır.
- **Delikler, havşalar ve yüksek duvarlar:** Yüzü iki yarım hâlinde gelen delik ve boru duvarını kesen küçük delik de delik sayılır ve matkapla delinir. Ø6'dan küçük silindirik havşa, kendi çapında düz uçlu takımla dalarak (altındaki delik neredeyse aynı çaptaysa matkapla) açılır. Derin cepte kalın freze, boyu çapının sekiz katını geçmedikçe tabana kadar iner; ince frezeye yalnız dar yerler kalır. Yüksek duvarın finişi, köşeler izin verdikçe Ø16'ya kadar frezeyle yapılır ve alçak duvarlar uzun takımı paylaşmaz. Finişte duvarda yalnız ince pay kaldığı için ilerleme, talaş incelmesine göre en çok 1,8 kat artar. Finiş, her yükseklikte yalnız duvarın durduğu yerde gezer; kabanın boşalttığı yere hızlı iner.
- **Sekiz kat kuralı ve özel takımlar:** Delik, cep ve açıklıkta takım boyu çapının sekiz katını geçiyorsa ve karşı uçtan daha kısa takımla işlenebiliyorsa o yer ikinci bağlamaya bırakılır. Delik, matkabın en kısa kaldığı uçtan tek seferde delinir; iki uçtan delinip ortada buluşturulmaz. Karşı uç da kısaltmıyorsa işlem kalır ve üstünde uyarı yazar. Plan bitince son bir denetim yapılır: işlenmeden kalan her yer nedeniyle panelde listelenir. Kütüphanede uygun takım yoksa üretilebilir ölçüde özel takım hesaplanır (uzun boyunlu freze, uzun matkap, Ø0,8'den başlayan ince bara), plana konur ve Kendi takımlarım'a eklenir. Ø5'ten küçük delikler tam ölçüsünde delinir.
- **Dişin yeri:** CAM'de `Diş çekme` seçilen silindirik yüze uygulanır; ölçü, başlangıç ve boy sorulur, boy verilmezse diş ilk kanalda ya da omuzda biter. Bölüm dişten kalınsa finiş tornalama onu önce dişin çapına indirir. Elle verilen diş, İşlem Planı yeniden çalıştırılınca yerinde kalır. Kısa diş boyu ve dişten sığ çıkış kanalı panelde yazılır. 3B'deki diş de seçilen kenardan başlar ve verilen boyda biter.
- **Küçük delikler ölçüsünde:** Tornada eksendeki küçük delik yalnız delinip bırakılmaz. Dibi düz cebi, sığıyorsa ince bir delik barası işler; öbürleri 0,1 mm küçük delinip finişle birlikte raybalanır, geniş ağzı bara açar. Hiçbiri uymuyorsa nedeni panelde yazılır.
- **Çekilemeyen diş:** Boyu bir buçuk hatveden kısa ya da takımın giremediği diş plana sessizce alınmamış kalmaz: panelde nedeniyle yazılır, karşı uçtan çekilebiliyorsa ikinci bağlamaya geçer. Diş önerisi kısa kanal diplerini diş saymaz.
- **Plan hazırlanırken** panel adımı ve geçen süreyi gösterir, Durdur planı keser. Takım yolları plan bitince bir kez hesaplanır.
- **Paso miktarı elle:** Her işlemde paso, yana paso, son paso, gaga boyu ve talaş payı − ve + düğmeleriyle ya da ok tuşlarıyla 0,01 mm adımla değişir (Shift ile 0,1 mm). "Her pasoyu ayrı ver" paso listesini açar (örneğin 1 / 0,6 / 0,3 / 0,1): liste dipte verildiği gibi biter, derinlik daha çoksa ilk değer başta yinelenir. Finiş tornalamada liste birden çok geçiş yapar, diş çekmede dalma miktarlarını verir. Elle verilen paso yeni planda aynı yüzün ya da aynı işlemin üstünde korunur, esneme hesabı onu değiştirmez ve yeni pasoyla yeniden yapılır. Paso listesi olan işlem tornada hazır kaba çevrimiyle (G71, G76) yazılmaz.
- **Esneme hesabı:** İşlem Planı her bağlama için parçanın kesme ve sıkma kuvveti altında ne kadar esnediğini sonlu elemanla hesaplar. Parça ayakların, çenelerin ya da tablanın değdiği yerden tutulur; her işlemin kuvveti, kestiği yerlerin en zayıfına ve en elverişsiz yönde uygulanır. Esneme finişte 0,02 mm'yi, kabada 0,1 mm'yi geçerse paso derinliği ya da ilerleme azaltılır (en çok üçte birine; işlem bununla en çok beş dakika uzuyorsa paso yirmide birine kadar). Bir işlem birden çok cebin duvarını kesiyorsa yalnız esneyen yerler ayrı bir işleme ayrılıp hafifletilir, ötekiler tam pasoyla kalır. Ayna yanında ikinci bağlamaya çok yer kalıyorsa orası henüz dolu, kalın bir kök sayılır. Sıkma parçanın biçimini 0,02 mm'den fazla bozuyorsa biçimli geniş ayak denenir. Yetmezse destek ya da başka bağlama önerilir. Sınırlar programın kabulüdür. Torna bağlamasında birden çok yönden frezelenen parçanın esnemesi, işlemin yapıldığı andaki biçimiyle hesaplanır: tornalama sırasında henüz açılmamış pencereler parçayı sağlam tutar. Bir yönün duvarları sonradan çok esneyecekse o yönün finişi kabanın hemen ardından, öbür yönler parçayı açmadan yapılır. Öbür bağlamalarda parça bağlamanın sonundaki biçimiyle alınır, bu yüzden ilk pasolarda gerçek esneme daha azdır. Takımın ve tezgahın esnemesi ile titreşim (tırlama) hesaba katılmaz. Büyük parçada hesap uzun sürer; İşlemler panelindeki kutuyla kapatılır, Bağlama > Esneme Hesabı ile ayrıca çalıştırılır. Çubuktan tornalanan parçada alın, kaba ve finiş tornalama sırasında aynaya doğru henüz kesilmemiş malzeme de hesaba girer.
- **Parçadan hesaplanan takımlar:** İşlem Planı her tabanın ve deliğin üstünde parçanın bıraktığı boşluğu yükseklik yükseklik ölçer. Önce yaygın ölçülerden bir takım seçer; yetmezse çapı, kesme boyunu, boynunu, sapını, tutucudan çıkan boyunu ve tutucusunu hesaplayıp takımı "Kendi takımlarım" kitaplığına ekler. Boyu çapının 5 katını geçen parmak frezeler "uzun", 10 katını geçenler "özel" diye işaretlenir ve kesme değerleri düşürülür (matkapta sınırlar iki katıdır). 16 katını (matkapta 30) geçen takım önerilmez. Bu sınırlar programın kabulüdür; takım üreticisinin değerleri önce gelir. Hiçbir takımın ulaşamadığı yerler işlem listesinde nedeni ve önerisiyle (karşı yön, ikinci bağlama, erozyon, tasarım) görünür. Karşılıklı iki duvardan geçen küçük delikler iki yandan ayrı ayrı delinir.
- **Eksik takımı plan yapar:** Dibe doğru daralan kavisli bir boşlukta plan, gövdesi karşı duvara değmeden eksene ulaşan delik barasını hesaplar, boşluğu duvardan eksene doğru kat kat boşaltır ve dibine kadar finişler. Derin omuz arkası ve çubuğu kesme için gereken derinlikte kalem, sapı ya da tutucusu parçaya değecek freze için uzunu yapılır; takım kitaplığa eklenir ve plan onunla yenilenir. Takım çapına göre fazla ince kalacaksa yapılmaz, nedeni ve çözümü yazılır.
- **Kalan kademe:** Tornada plan sonunda dış yüzey parçayla karşılaştırılır; işlenmeden kalan kademe varsa yeri ve yüksekliğiyle yazılır. Kesilen uçtaki pah, parça kopmadan kesme kalemiyle ya da ikinci bağlamada tornalanır. Tezgah plandan sonra değişirse panel planın eskidiğini söyler.
- **Trokoidal boşaltma:** Kaba boşaltma ve Cep işlemlerinde "Desen" altında seçilir. Takım tam kesme boyuyla iner, yana ince paso alır ve dar yerde halkalar çizerek ilerler. Dalış yerinde ve dar köşelerde takım kısa süre daha geniş sarılır.
- **İkinci iş mili:** Bağlama > İkinci İş Mili, parçayı karşı aynaya aktarır, çubuktan keser ve arka yüzü aynı programda işler. Ayna, eş dönüş ve eksen kodları tezgah üreticisine göre değişir; Tezgah penceresinde yazılır. Fanuc'taki hazır kodlar Haas tipi tezgahlar içindir, Siemens'te ayna kodları boştur. Eksik kod varken program yazılmaz. Mazatrol çıktılarında aktarma yoktur.
- **Mazatrol:** torna işlemleri Smooth Ez birimleri olarak, kumandada yüklenen dosya (.PBQ) ya da ekrandaki sırayla elle girilecek liste biçiminde yazılır. Aynaya bakan omuzların arkası ve parçayı kesme T.KNL birimi olur. Kama kanalı gibi frezeleme Mazatrol birimi olarak yazılmaz; tornadan sonra çalışacak ayrı bir EIA programı olarak verilir, sıfırı parçanın bitmiş alnıdır.
- **Tezgahta ölçme:** Delik > Prob ile Sıfır Alma, düz yüz, X veya Y'ye dik yan yüz, delik ya da göbekten sıfır noktasını düzeltir. Prob ile Ölçü Denetleme, ölçü tolerans dışındaysa programı durdurur. Fanuc ve Mazak EIA çıktısı Renishaw Inspection Plus makrolarını ister, Heidenhain kendi TCH PROBE çevrimlerini, Siemens ve LinuxCNC kendi dokunma komutlarını kullanır. GRBL'de, tornada ve eğik düzlemde yoktur.
- **Denenmedi:** hiçbir program gerçek tezgahta çalıştırılmadı. İlk çalıştırmayı parçasız, düşük hızda ve tek satır ile yapın.

## Makine elemanları

"Makine Elemanları" sekmesinde 66 hesap vardır: mil, yatak, geçme, cıvata, perçin, kaynak, düz, konik ve sonsuz vidalı dişli, kayış, zincir, kaplin, kavrama, fren, volan, yay, mukavemet, yorulma, vinç ve halat, mengene. Değerleri yazdıkça sonuç, denetimler, hesap adımları ve kaynak görünür; hesaplar çizimle birlikte saklanır, rapor olarak kaydedilir.

- Mil, kama, rulman, cıvata, dişli (gerçek evolvent dişli, helis dahil) ve yaylar tek düğmeyle 3B model olur. Hesap değişince "Modeli güncelle" aynı özellikleri yeniler, üzerlerine eklediğiniz işlemler kalır.
- Mil modelde çift tıklanınca kademe boyları, çapları ve toplam boyu üzerinde yazar ve oradan değişir. Bir kademenin boyu değişince toplam boyun değişmesi ya da sabit kalması ve farkı alan kademe seçilir. Kama yuvaları, aynı eksendeki rulmanlar ve hesaptaki yatak ve yük yerleri birlikte kayar; kademesine sığmayan yuva ve kendisiyle kesişen kesit bildirilir.
- Mil kademelerine yazılan geçmeler (k6, h6) modele 3B tolerans olarak yazılır; CAM sekmesindeki Toleranslı Plan bunları okur. Tornada her çap kendi toleransının ortasına işlenir: Ø30 k6 için Ø30,0085, Ø35 h6 için Ø34,992. "Toleransları Çizime Aktar" aynı toleransları teknik resimdeki çap ölçülerine yazar.
- Mil hesabı, çözülmüş statik analizle yan yana gösterilir.
- "Projelerim" altındaki 19 proje (mengene, köprülü, monoray, kollu döner ve kule vinç takımı, palanga, çekme vinci, asansör kasnağı, konik dişli, sonsuz vida, kayış tahrikleri, kaplinler, yatak, volan) hesaptan parça parça kurulan bir 3B montaj olur. Satın alınmayan her parçanın imalat resmi vardır; rulman, keçe, segman, cıvata, pul, kama ve tıpa gibi hazır parçalar ölçü ve standart numarasıyla parça listesindedir.
- Mengene gerçek bir tezgâh mengenesi gibi kurulur: döküm gövde ve sabit çene, kızakta yürüyen uzun hareketli çene, sertleştirilmiş çene plakaları, trapez vida ve somun, baskı pulu, kol, hizalama kamaları ve tezgâha bağlama yarıkları. Çene genişliği 100 ile 300, açıklık 40 ile 400 mm arasında seçilir. Kuvvet trapez vidadan gelir, kuvvet artırıcı ünite yoktur. Kol göbeği tezgâh tablasının dışında kalmalıdır.
- Konik dişli ve sonsuz vida, gövdesi, rulmanları, keçeleri, ayar sacları ve yağ tıpalarıyla kapalı birer redüktördür.
- Her proje ve her parça kendi sekmesinde kurulur, açık çizim değişmez. Var olan modelin yanına koymak için hesap penceresinde "Açık çizime ekle" seçilir. Daha önce kurulmuş bir model kendi yerinde güncellenir.
- "Teknik resim" düğmesi her parça için ölçüleri, ISO geçmeleri, geometrik toleransları, yüzey işaretleri ve anteti hazır bir pafta, montaj için poz numaralı parça listesi olan bir pafta çizer. "2B çizim" aynı resimleri çizim alanına gerçek ölçüde koyar.
- Konik ve sonsuz vidalı dişlilerin dişleri modelde gerçekten açılır ve eş dişliler küçük bir boşlukla kavraşır. Halat tamburunda kanal sağ ve sol helis olarak işlenir. Teknik resimde dişliler ISO 2203'e göre dişsiz çizilir, diş verileri tablodadır; tambur kanalı halka olarak gösterilir.
- Kanca, yüke, tahrik grubuna ve dayanım sınıfına göre DIN 15401-1 ölçülerinden seçilir; somunu, eksenel rulmanı ve traversiyle çizilir. Ölçüler vinç üreticilerinin yayımladığı tablolardan alınmıştır, siparişten önce üreticinizin kataloğuyla karşılaştırın.
- Köprülü vinçte baş kirişler, yürüme tekerlekleri, köprü ve araba yürütme tahriki; monorayda araba tahriki; kollu döner vinçte döndürme rulmanı, pinyon ve döndürme tahriki hesaplanır ve modele konur. Kaldırma tahrikinin redüktörlü motoru da modeldedir. Redüktörlü motorlar, döndürme rulmanı ve tamponlar satın alınan parçalardır: güç, devir ve moment hesaptan gelir, dış ölçüleri yaklaşıktır.
- Vinçlerde elektrik donanımı, fren seçimi ve yürüme yolu yoktur. Köprülü ve kollu döner vincin kurulması yarım dakikayı, paftaları bir dakikayı bulabilir.

Hesaplar yayımlanmış bağıntılardan yazılmıştır ve tasarım tahminidir; standartların tam denetiminin yerine geçmez. Rulman yük sayıları ve dişli malzemesi dayanımları tipik katalog değerleridir, seçtiğiniz üreticinin değerleriyle denetleyin. Kaldırma makineleri ön tasarımdır; yapılmadan önce yetkili bir mühendisin onayı gerekir.

## Sac metal kalıpları

"Kalıp Araçları" sekmesindeki "Sac Metal" bölümünde **Kesme ve Delme Kalıbı** (`KESMEKALIBI`) açık modeldeki sac parçayı okur (bükümlü parçanın açınımını alır) ve kalıbı kurar:

- Band yerleşimi ve malzeme verimi, istasyonlar, kesme boşluğu, kesme, sıyırma ve pres kuvveti, basınç merkezi, plaka kalınlıkları, zımbada basma ve burkulma, pres önerisi
- Adım: dayama pimi, tek yan çakı (`YANCAKILIKALIP`) ya da karşılıklı iki yan çakı; yan çakı kesme payı, ökçe ve sertleştirilmiş bant dayaması hesaba ve kalıba girer (4 mm kalınlığa kadar)
- Kolonlu, kılavuz plakalı veya serbest kalıp: plakalar, zımbalar, pilotlar, dayama, sap, kolon ve burçlar, cıvata ve pimler ayrı parçalar olarak; montaj ve parça resimleri "Teknik resim" düğmesiyle

Parçanın bantta duruşu kesme, kombine kesme ve hassas kesme kalıplarında seçilir: en az fire, yatay, dikey ya da verdiğiniz açı. Seçeneklerin malzemeden yararlanma yüzdesi, adımı ve bant genişliği yan yana görünür, birine basınca kalıp ona göre hesaplanır. Bükümlü parçada büküm çizgisi hadde yönüyle 45°'den küçük açı yapıyorsa uyarı gelir.

**Kombine Kesme Kalıbı** (`KOMBINEKALIP`) delikleri ve çevreyi aynı vuruşta keser:

- Altta delik dişilerini de taşıyan alt çakı, üstte kesme plakası ve delme zımbaları; lastik yaylı sıyırıcı, yaylı bant pimleri, presin düşürücü çubuğuyla çalışan itici
- Alt çakıda en ince et denetimi, lastik yay seçimi, itici pim ve köprü hesabı; et yetmiyorsa adımlı kesme kalıbını önerir

**Hassas Kesme Kalıbı** (`HASSASKESMEKALIBI`) kenarı bütün kalınlıkta düz ve parlak çıkması istenen parçalar içindir (1 ile 8 mm arası sac):

- Kalınlığa göre ringzacke (V dişi) ölçüsü, kesme boşluğu, ringzacke, karşı zımba ve toplam pres kuvveti, ringzackeye göre köprü ve kenar payı
- Baskı plakası, kesme zımbası, dişi halka, karşı zımba, delme zımbaları, delik pullarını geri iten pimler, baskı ve karşı pimler; 4,5 mm'den kalın sacda ringzacke dişi halkada da yapılır
- Keskin köşe, dar delik, ince et ve yüksek dayanım için uyarı
- Üç etkili hassas kesme presi ister; bağlama sapı yoktur. Presin kendi pim yerleşimi ve bağlama ölçüleri bilinmez, pimleri presinize göre kaydırın

**Bükme Kalıbı** (`BUKMEKALIBI`) bükümlü sac parçanın bükümlerini modelden okur:

- Karşılıklı iki 90° büküm için yaylı ya da pres yastığından karşı baskılı U kalıbı, tek büküm için (15° ile 120° arası) V kalıbı
- Geri yaylanmaya göre zımba yarıçapı ve açısı, kalıp ağzı, sac boşluğu, bükme ve karşı baskı kuvveti, en küçük yarıçap ve en kısa kol denetimi, yay ve pres seçimi, pres stroku
- Tek yanlı L kalıbı (`LBUKMEKALIBI`): 90° büküm tek çenede, düz kol karşı baskıda; yan itmeyi karşı dayama, kaymayı parçadaki deliğe giren merkezleme pimi karşılar
- Bir kalıp bir V, bir L ya da bir U bükümünü yapar; daha çok bükümü olan parçada kalıpta yapılacak büküm seçilir

**Kenar Kıvırma Kalıbı** (`KIVIRMAKALIBI`) üst üste katlanan kenarı bitirir:

- İlk 90° büküm tek yanlı L kalıbında yapılır; bu kalıbın iki istasyonu kenarı 45° yüzle 135°'ye yatırır, sonra kapalı ya da aralıklı olarak ezer
- Yatırma ve ezme kuvveti, karşı dayama ve cıvataları, iki istasyonun ortak basınç merkezi, kapanma takozlarıyla sınırlanan yükseklik
- 0,3 ile 4 mm arası sac, düz parça; damla kıvrım için değildir

**Yuvarlama Kalıbı** (`YUVARLAMAKALIBI`) menteşe gözü gibi yuvarlatılan kenarı sarar:

- Kenarın ucu önce tek yanlı L kalıbında 90° bükülür; o kalıp aynı parçayı okuyunca çenesinin dibine biçim oyuğu açar
- Sac bu kalıpta iki gövde arasındaki yarığa dik konur, zımba inerken kenar yuvarlak kanalda sarılır
- Tarafsız eksene göre yuvarlama boyu, yuvarlama kuvveti, dik duran sacda burkulma, gövdede eğilme; açınımla fark varsa uyarı
- 180° ile 340° arası, iç çap en az 2·S

**Çekme Kalıbı** (`CEKMEKALIBI`) düz tabanlı silindirik kabı modelden okur (flanşlı ya da flanşsız) ya da ölçüleri elle alır:

- Sacın orta yüzeyinden açınım çapı, kesme payı, S/D oranına göre çekme sayısı ve her çekmenin çapı, derinliği, yarıçapları ve kuvveti
- Ters kalıp: zımba altta, pot çemberi pres yastığının pimleri üstünde, çekme halkası ve itici üst kalıpta. Sonraki çekmelerde pot çemberi, önceki kabın geçtiği bir kovandır; kaçıncı çekmenin kalıbı kurulacağı seçilir
- Çekme boşluğu, halka ve zımba yarıçapları, pot basıncı, çekme işi, pres kuvveti ve stroku
- Flanşsız kabın ağzı istenirse aynı vuruşta kesilir: zımbadaki omuz vuruşun sonunda halkanın deliğine girer ve fazlayı kıstırarak keser. Açınım, kesme kuvveti ve kesilen halka buna göre bulunur. Birden çok çekmeli kapta kesen, son çekmenin kalıbıdır; çapına göre kalın saclı kapta kesecek halkaya yer kalmaz ve program bunu söyler. Ağız incelir ve keskin çapaklı çıkar, tamburlanması gerekir, kesen köşeler çabuk aşınır
- Flanşlı kap yalnızca tek çekmede; kare, konik ve kademeli kaplar için değildir

**Flanş Kesme Kalıbı** (`FLANSKESMEKALIBI`) çekilmiş ya da biçimlendirilmiş parçanın düz flanşında kalan düzensiz kenarı ölçüsüne keser. Bitmiş parça modelden okunur; flanşın çevresi yuvarlak, köşeli ya da serbest biçimli, gövdesi eğimli ya da birden çok olabilir:

- Kesme payı, kesme boşluğu, kesme, sıyırma ve itme kuvveti, pres, çakıda gövdenin yanında kalan en ince et
- Parça gövdesiyle alt çakının yuvasına oturur; dişi halka üstten iner, halkanın içindeki yaylı itici önce flanşı bastırır, sonra parçayı halkadan çıkarır. Pay halkasını lastik yaylı sıyırıcı çakıdan kaldırır
- Yayların sayısı ve boyu, dayamalı cıvatalar, plaka kalınlıkları, sütunlar ve kapanma takozları hesapla gelir; parçalar ölçülü resimleriyle çıkar
- Flanş düz olmalıdır. Flanşsız kabın ağzını kesmez (bunun için Çekme Kalıbı), flanştaki delikleri delmez; pay halkası elle ya da kancayla alınır

**Bükmeli Adımlı Kalıp** (`BUKMELIADIMLIKALIP`) L, U, Z, şapka ve basamak biçimli, çok bükümlü parçayı banttan tek kalıpta bitirir:

- İstasyonlar sırayla delikleri deler, parçaların arasını çentikle açar, bandı dayar, kolları aşağı büker ve köprüyü keserek parçayı ayırır
- Karşılıklı iki çentik zımbası birer adım şaşırtmalı ya da aynı istasyonda; adımı dayama pimi ya da çentik zımbasıyla bir yapılan, ökçeli yan çakı ve sertleştirilmiş dayaması sağlar
- Bükümler bant boyunca yatmak zorundadır; başka duruşların yararlanma yüzdesi, burada neden kullanılamadığıyla birlikte gösterilir
- Adım, bant genişliği, köprü ve malzeme verimi; kesme, bükme ve sıyırma kuvveti, basınç merkezi, pres seçimi
- Bükme adası, bükme zımbaları ve arkalarındaki karşı dayamalar, bandı da tutan yaylı sıyırıcı, arama pimleri; bandın istasyonlardaki hali 3B montajda görünür
- Birden çok bükümde parça uçtan tabana doğru bükülür, her kademe ayrı istasyondadır. Yukarı bükümleri dişi plakadan yüksekte duran bloklar yapar; yaylı pimler bandı beslemeden önce bu blokların üstüne kaldırır. Bükülmüş ucun zımbaya çarpmaması için zımbanın ucu inceltilir, kalan kesitteki gerilme denetlenir
- Ucu içe, tabanın altına dönen kollar (C biçimi) kam kızağıyla bükülür: önce zımba kolu indirir, sonraki istasyonda kama kızağı içeri iter, dıştaki destek kolu tutar, yaylar kızağı geri alır
- Tabandaki kabartma ve nervürler modelden okunur, başka programdan gelen parçada da. Aşağı bakanı zımba, yukarı bakanı dişi plakadaki lokma basar; kuvvet ve sacın uzaması denetlenir, bant beslemeden önce kabartmaların üstüne kaldırılır
- 0,3 ile 3 mm arası sac, 90° bükümler, en çok 70 mm kol

**Çekmeli Adımlı Kalıp** (`CEKMELIADIMLIKALIP`) düz tabanlı silindirik kabı banttan koparmadan çeker. Kap modelden okunur, taban ve flanş delikleri de:

- İstasyonlar: arama delikleri, açınımı ikişer köprüyle taşıyıcıya bağlı bırakan iç ve dış kesikler, boş istasyon, gereği kadar çekme (en çok altı), köşe yarıçapları küçükse kalibre, delikler, ayırma
- Sacın tamamı ilk çekmede kalıba alınır, sonraki çekmelerde flanş değişmez; her çekmenin çapı, derinliği, yarıçapları, oranı ve kuvveti tabloda yazılıdır
- Kesikler arasındaki halka, sac içeri çekilirken ve kap taşıyıcıdan yüksekte dururken esner; uzaması hesaplanır
- Çekme halkaları ayrı gövdelidir, içlerindeki yaylı iticiler kabı çıkarır; kılavuzlu pimler bandı kabın boyu kadar kaldırır. Sonraki çekmelerde gelen kabın içine bir pot bileziği girer
- Vuruşta bir ya da yan yana iki kap. Flanşsız kabın ağzı son istasyonda kıstırılarak kesilir
- 0,3 ile 2 mm arası sac. Derinlik sınırını bandı kaldıran ve baskı plakasını iten yaylar koyar (kabaca 35 mm); kalın sacda geniş kapların yayları sığmaz, program bunu söyler
- Kesik, halka, köprü ve taşıyıcı genişlikleri yaygın değerlerdir; açınım çapı ilk bant denemesinden sonra düzeltilmelidir

**Kare Kap Adımlı Kalıbı** (`KAREKAPKALIBI`) flanşlı kare ve dikdörtgen kabı aynı yolla, tek çekmede yapar. Kap modelden okunur, delikleri de:

- Açınımın kenarları sacın açılmış boyundan, köşeleri kabın alanından bulunur; kap bantta en az malzeme isteyen yönde durur
- Çekme derinliğini köşe yarıçapı sınırlar (yarıçapın 4 ile 8 katı, en çok kap eninin 0,8 katı); sınır aşılırsa program söyler
- Küçük yarıçaplar önce büyük çekilir, sonraki istasyonda ölçüsüne basılır
- Köşeli çekme halkası, zımba ve iticiler; taban ve flanş delikleri; flanş ölçüsünde ayırma

Sınırlar: bükmeli adımlı kalıp yalnızca bant boyunca yatan bükümleri yapar ve vuruşta bir parça verir. İçe dönen uç yalnız tabandan sonraki ikinci büküm olabilir, karşılıklı iki uç arasında kalıba en az 6 mm kalmalıdır. Kabartma yalnız tabanda yapılır, içe dönen uçlu parçada yapılmaz; panjur, köprü ve boyunlu delik yoktur. Kare kap flanşlı olmalı ve tek çekmede çıkmalıdır; köşelerinin açınımı deneme çekmesi ister. Sonuç ön tasarımdır; imalattan önce bir kalıpçı denetlemelidir.

## Plastik kalıpları

"Kalıp Araçları" sekmesindeki "Plastik" bölümünde **Enjeksiyon Kalıbı** (`ENJEKSIYONKALIBI`) açık modeldeki plastik parçayı okur ve iki ya da üç plakalı kalıbını kurar:

- Modelden okunanlar: açılma yönü (elle de seçilir), ayırma düzeyi, et kalınlığı, hacim, izdüşüm alanı, erkeğe sarılan yükseklik, yolluğun ve itici pimlerin girebileceği yerler. Çekme payı ve soğuma değerleri 14 plastik için hazırdır (ABS, SAN, PS, PMMA, PC, PP, PE-HD, PE-LD, sert PVC, PA 6, %30 cam elyaflı PA 6, PA 66, POM, PBT). Eğimsiz yan yüzler ve plastiğin aşındıracağı lokma çeliği uyarılır
- Hesap: kapama kuvveti ve makine, akış yolunun et kalınlığına oranı, soğuma ve çevrim süresi, soğutma gücü ve suyu, yolluk, dağıtıcı ve yolluk ağzı ölçüleri, itme kuvveti, pim sayısı ve çapı, erkek plakanın esnemesi ve destek kolonları
- 1, 2, 4, 8 ya da 16 göz (8 ve 16 göz yandan yolluk ve itici pimle; dağıtıcı her göze aynı uzunlukta gider); "Lokmalar" seçeneğiyle her göze ayrı lokma ya da bütün gözleri, dağıtıcıyı ve yolluk burcunu içine alan tek lokma (yandan yolluk ve itici pimle, yan maçasız; kalıp küçülür); parçadan kesilen dişi ve erkek lokmalar, kalıp seti plakaları, ayaklar, itici grubu, kılavuz sütun ve burçlar, geri itme pimleri, yolluk burcu, merkezleme bileziği, soğutma kanalları, O-ring ve rakorlar, cıvata ve pimler ayrı parçalar olarak; montaj ve parça resimleri "Teknik resim" düğmesiyle
- Kalıp takımı: iki yarımı kaçırmayan konik kilitler, itici plakalarının kılavuz ve burçları, itme yolunu sınırlayan durdurma bilezikleri, kalıbı taşırken iki yarımı bir arada tutan taşıma kilitleri, kalıbın kütlesine göre seçilen taşıma dişleri, altta ayaklar ve plakaları açma cepleri. Yerleri su kanalları, cıvatalar, sütunlar ve kızaklar arasında aranır; yer kalmayan eleman kurulmaz
- Geri itme yayı: "İticiyi geri getiren" seçeneğiyle geri itme pimlerinin çevresine kalıp yayları (ISO 10243) konur. Ön sıkışma itici plakaların ağırlığından, yayın boyu itme yolundan ve en çok % 35 sıkışmadan bulunur; ayakların yüksekliği ile erkek plakadaki yay yuvaları buna göre seçilir. Sıyırıcı plaka ve eğik iticiyle birlikte kurulmaz
- Sepet gibi yan duvarları çok delikli ve eğimli parçalarda delikler yan maçayla kapatılır. Uzun parçalar (boyu eninin iki katından fazla) kalıba yan yana yerleşir ve uzun kenarından dolar
- Basamaklı ayırma yüzeyi: kenarının bir bölümü daha yüksekte ya da alçakta olan parçada iki yarım, kenarın çoğunun bulunduğu düzlemde buluşur; kalan bölümde lokmaya 12 mm geniş, yanları 7° eğimli bir basamak eklenir. Basamağın altı düz olmalıdır; eğik ya da kavisli kenarda ve yan maçalı parçada yarımlar parçanın yanında dik kapanır. Yandan yolluk basamağa denk gelirse söylenir
- Yan maça: açılma yönünde çıkmayan yan delikler ve dışa bakan girintiler bulunur, bunları kapatan burunlar dişi lokmadan ayrılır. Kızak yolu, çekme kuvveti, eğik pimin çapı ve açısı, kilit takozuna gelen kuvvet hesaplanır; kızak, eğik pim, kilit takozu, kılavuz çıtalar, bilyalı pimler ve dayama pimi plakalardaki yuvalarıyla kurulur. Parçanın bir yanında 1, 2 ya da 4 gözle, karşılıklı iki yanında tek gözle çalışır; tek gözde iki eksende, dört yana kadar kızak da kurulur, soğutma kanalları eğik pimlerin yanından geçirilir. "Yan maçayı çeken" seçeneğiyle kızağı hidrolik silindir de çeker: silindirin çapı çekme kuvvetinden, taşıyıcısı ve cıvataları silindirin kuvvetinden hesaplanır, kilit takozu maçayı yine tutar; eğik pim yetmediğinde silindire kendiliğinden geçilir.
- Eğik itici: parçanın iç duvarındaki, içe bakan tırnaklar modelde bulunur. İtme yolundan ve tırnağın derinliğinden eğim açısı, tırnağın altındaki dar yerden kalınlık, itme kuvvetinden eğilme hesaplanır; açı 12°yi aşacaksa itme yolu uzatılır. Eğik iticiler, bronz kılavuzları ve itici plakada ayaklarının yürüdüğü kanallar kurulur; su kanalları ve itici pimler onların yanına kaydırılır. Tırnaklar tek eksende, bir ya da karşılıklı iki duvarda olabilir
- Sıyırıcı plaka: "Parçayı iten" seçeneğiyle itici pimlerin yerine geçer. Plakanın kalınlığı esnemesinden, parça kenarına basıncı itme kuvvetinden hesaplanır; sıyırıcı lokma erkeğe 0,2 mm boşluk ve 5° koniyle oturur, plaka dört çubukla itilir ve hareketli taraftaki sütunlarda kayar. Parçanın kenarı ayırma düzleminde bitmelidir; yan maçayla birlikte kurulmaz
- Üç plakalı kalıp: 2 ve 4 gözde "Yolluk" seçeneğiyle parçalara üstten nokta yolluk girer, dağıtıcı dişi plakanın üstünde kalır ve kendiliğinden kopar. Yolluk ağzının çapı, yolluğun düşeceği açılma ve sıyırma yolu, makinede gereken açılma hesaplanır; yolluk sıyırma plakası, taşıyıcı sütunlar, mesafe cıvataları, yolluk çekici pimler, kilit burçları ve uzun memeye uygun yolluk burcu kurulur. Yolluk bir soğutma kanalına denk gelirse kanallar kaydırılır. Yan maça ve sıyırıcı plakayla birlikte kurulmaz
- Sıcak yolluk: 2 ve 4 gözde her parçaya kendi ısıtmalı memesi üstten girer, yolluk artığı kalmaz. Meme boyu parçanın ağırlığına ve plastiğin akışına göre seçilir; dağıtıcının ısıtma gücü, ısıl uzaması, basınç pullarındaki soğuk boşluk ve dağıtıcı boşluğu üstünde dişi plakanın esnemesi hesaplanır. Dağıtıcı (4 gözde H biçiminde, dengeli kollu), rezistanslar, kanal tapaları, memeler, basınç ve merkezleme pulları, giriş burcu, çerçeve plakası ve bağlantı prizi kurulur; dağıtıcının resmi soğuk ölçüleri verir. Yan maça ve sıyırıcı plakayla birlikte kurulmaz
- **Sıkıştırma ve transfer kalıbı** (`SIKISTIRMAKALIBI`, `TRANSFERKALIBI`): fenolik, üre, melamin, epoksi, DAP ve BMC gibi ısıyla sertleşen plastikler için aynı parçadan kurulur. Sıkıştırmada tozun hacminden toz boşluğunun derinliği, parça derinliğine göre basınç ve pres kuvveti; transferde pota çapı, bir baskılık toz, pota alanının göz alanına oranı hesaplanır. İkisinde de pişme süresi, ısıtma gücü ve rezistansların yüzey yükü bulunur. Su kanallarının yerini fişek rezistanslar alır; yükleme plakası ya da pota plakası, pota gömleği, pota zımbası ve ters yolluk burcu, iki uçta yalıtım levhalarıyla eklenir
- **Şişirme kalıbı** (`SISIRMEKALIBI`): şişe ve bidon gibi içi boş parçalar için ekstrüzyon şişirme kalıbı. Modelden ağzın yönü ve çapı, iç hacim, et kalınlığı, dış çevre ve iki yarımın açılacağı yön okunur. Altı plastik için hortumun çapı ve eti, şişirme oranı, kafa ölçüleri, dipte hortumu sıkma kuvveti ile hava kuvvetinin büyüğünden kapama, soğuma ve çevrim süresi, soğutma suyu hesaplanır. 1 ya da 2 göz; her yarımda dip, gövde ve boyun bloğu, 45° kesme kenarı ve çapak yuvası, soğutma kanalları, arka plakalar, kılavuzlar, çakı plakaları ve üfleme pimi kurulur. Kulplu bidonda kulpun açıklığı modelden bulunur; hortum kulpu örtecek genişlikte seçilip kulpa doğru kaydırılır, açıklığın içinde de kesme kenarı ve çapak yuvası açılır. Kulp ayırma düzleminde durmalıdır

Sınırlar: yan maçalar tek eksende çalışır; iki eksende yan deliği ya da tırnağı olan ve hem yan maça hem eğik itici isteyen parça reddedilir. Eğik iticinin 12° sınırı, 1,3 mm fazla yolu ve 150 MPa eğilme sınırı yaygın ya da seçilmiş değerlerdir. Yan maça içinde soğutma kanalı yoktur, eğik pimin 300 MPa eğilme gerilmesi tipik değerdir. Maça silindirleri yaygın blok silindir ölçülerindedir, siparişte seçilen üreticininkiyle karşılaştırılmalıdır; hidrolik devre ve konum anahtarlarının bağlantısı çizilmez. Sıyırıcı plakada soğutma kanalı yoktur. Sıcak yolluk memeleri genel ölçülerdedir; siparişte seçilen üreticinin ölçüleriyle değiştirilmelidir, iğneli (valf) meme ve memelerin kendi ısıtma gücü yoktur. Üç plakalı kalıpta her parçaya tek noktadan girilir; kilit burçlarının tutma kuvveti hesaplanmaz, koni açısı, sıyırma yolu ve düşme payı yaygın değerlerdir. Yan yüzeylere çıkma eğimi kendiliğinden verilmez. Plastiklerin sıcakken esneklik modülü, sürtünme ve hava kanalı derinlikleri tipik değerlerdir, malzeme üreticisinin verisiyle değiştirin. Sıkıştırma ve transfer kalıbında yan delikli parça ve sıyırıcı plaka yoktur, sıkıştırma kalıbında parça üstteki zımbadan itilir; reçinelerin pişme süresi, toz hacim oranı ve pim basıncı sınırı (30 MPa) yaygın ya da seçilmiş değerlerdir. Şişirme kalıbı iki yarımdan oluşur: iki yarımın bırakmayacağı kulp ya da derin girinti taşıyan parça reddedilir, dip çukuru ve vida dişi gibi sığ tersliklerde uyarı verilir; boyun ile dip arasında en az 64 mm gövde gerekir, duvarın her yerdeki kalınlığı benzetilmez, hortumun kafadan çıkınca şişme oranları yaygın değerlerdir. Dolum, katılaşma ve çarpılma benzetimi yapılmaz. Sonuç ön tasarımdır; imalattan önce bir kalıpçı denetlemelidir.

## Metal döküm kalıpları

"Kalıp Araçları" sekmesindeki "Döküm" bölümünde **Basınçlı Döküm** (`BASINCLIDOKUMKALIBI`) açık modeldeki alüminyum ya da magnezyum parçayı okur ve soğuk kamaralı makine için kalıbını kurar:

- Hesap: et kalınlığına ve alaşıma göre dolum süresi, yolluk ağzının alanı ve metalin hızı, dağıtıcı kesiti, taşma ceplerinin hacmi, dağıtıcı ve topukla birlikte açma kuvveti, makine, piston çapı, kovanın doluluğu ve piston hızı, katılaşma ve çevrim süresi, ısı yükü ve su, parçayı itme kuvveti ve pim basıncı, hareketli plakanın esnemesi
- 1, 2, 4 ya da 6 göz. 4 ve 6 göz tek sırada dizilir, dağıtıcı her gözden sonra incelir (gözler aynı anda dolmaz, ortadakiler önce dolar). Gözler, yelpaze yolluk, dağıtıcı ve taşma cepleri çekme payı eklenmiş modelle birlikte aynı lokmadan kesilir; döküm kovanı, piston ucu, itici pimler (topuk, dağıtıcı ve ceplerin altında da), soğutma, kılavuzlar ve plakalar ayrı parçalardır. Montajda döküm, dağıtıcısı ve topuğuyla görünür
- Çinko (Zamak 3 ve 5) seçilince ya da `ZAMAKKALIBI` ile kalıp sıcak kamaralı makineye göre kurulur: kovan ve piston yerine makinenin memesine oturan konik yolluk burcu ile hareketli yarımda yolluk konisi. Koninin içinden, su perdesiyle ucuna kadar çıkan su geçer. Burç ile koni arasındaki kesit her yükseklikte dağıtıcıdan büyük tutulur; dolum süresi, yolluk ağzı, basınç ve çevrim çinkonun değerleriyle hesaplanır
- Yan maça: yan delikler ve dışa bakan girintiler modelde bulunur, bunları kapatan burunlar lokmadan ayrılır. Kızak yolu, metalin burnu sıkması ve çekme kuvveti, eğik pimin çapı, metalin kilit takozunu itmesi ve bunun açma kuvvetine payı hesaplanır; kızak, burun, eğik pim, takoz, çıtalar, dayama ve bilyalı pim kurulur. Metal maçalara dik yandan girer; dişi lokmanın kovanın iki yanında kendi su kanalları olur. "Yan maçayı çeken" seçeneğiyle kızağı hidrolik silindir de çeker: silindirin çapı çekme kuvvetinden, taşıyıcısı ve cıvataları silindirin kuvvetinden hesaplanır, kilit takozu maçayı yine tutar; eğik pim yetmediğinde silindire kendiliğinden geçilir.

Sınırlar: yan maçalı kalıp tek gözlüdür, maçalar tek eksende çalışır; Ø80 silindirin de çekemeyeceği geniş ya da derin girintiler reddedilir; silindirler yaygın ölçülerdedir, siparişte üreticininkiyle karşılaştırılmalıdır, hidrolik devresi çizilmez; maçanın içinde su kanalı yoktur. Eğik pimin 300 MPa eğilme gerilmesi ve 3 mm fazla kızak yolu yaygın değerlerdir. Sıcak kamaralı makinenin pistonu ve memesinin ölçüsü hesaba girmez; makinenin kitabıyla karşılaştırılmalıdır. Soğuk kamaralı kalıpta topuğun karşısında ayrı soğutmalı dağıtıcı ve vakum bağlantısı yoktur; hava kanalları resimde notla verilir. Soğuma katsayısı, büzülme ve pim basıncı ile piston yolu yaygın değerlerdir. Dolum ve gözenek benzetimi yapılmaz. Sonuç ön tasarımdır; imalattan önce bir kalıpçı denetlemelidir.

### Kokil (yerçekimi) döküm

**Kokil Döküm Kalıbı** (`KOKILKALIBI`) alüminyum parçayı okur ve metalin kendi ağırlığıyla dolduğu, ayakta duran iki parçalı kalıbı kurar:

- Parçanın hangi yanının yukarı bakacağı kendiliğinden ya da elle seçilir
- Hesap: dolum süresi, düşey yolluğun alt ve üst çapı, en çok 0,5 m/s hızla dolduran yolluk ağzı, besleyicilerin sayısı ve ölçüsü (ısı ve hacim kuralı), duvarın ve besleyicinin katılaşma süresi, kalıbın havaya verebildiği ısıya göre çevrim, itme kuvveti ve pim basıncı
- Kalıp: döküm havşası, yolluk ve açık besleyiciler iki yarımda modelle birlikte kesilir; itici pimler ve plakaları, geri itme pimleri, kılavuz sütun ve burçlar, ayaklar ve bağlama plakaları ayrı parçalardır
- Bir yanında delik olan parçada yan maça: sabit yarımda kayan maçayı, kalıp açılmadan önce yandaki hidrolik silindir çeker; çekme kuvveti, silindir, ayakları ve plakası hesaplanır, besleyiciler ve kılavuzlar maçaya yer açacak biçimde yerleşir
- Malzemeler: AlSi7Mg, AlSi9Mg, AlSi12, AlSi8Cu3, AlCu4Ti

Donmadan dolmayacak ince duvar, hızlı ağız, yetmeyen besleme ve geç soğuyan kalıp söylenir. Sınırlar: tek göz; yan delik yalnız bir yanda ve tek maçayla çıkarılır, silindirler yaygın ölçülerdedir ve hidrolik devresi çizilmez, maçayı metalin yüksekliği ittiği için ayrı kilit kaması yoktur; kum maça yoktur; hava kanalları ve kaplama resimde notla verilir; yolluğun alt çapı Ø10'dan küçük yapılmaz, küçük parçada hızı döken kişi belirler. Kaplamanın ısı iletimi, büzülme, besleyici verimi (% 14) ve havaya ısı geçişi yaygın değerlerdir; dolum ve gözenek benzetimi yapılmaz. Sonuç ön tasarımdır; imalattan önce bir kalıpçı denetlemelidir.

### Devirmeli döküm

**Devirmeli Döküm Kalıbı** (`DEVIRMELIKALIP`) alüminyum parçayı okur ve yatarken üstündeki potaya metal dökülen, sonra yavaşça dikilirken dolan kalıbı kurar. Düşey yolluk yoktur: metal yüksekten düşmez, geniş bir ağızdan sakin akar, hava aynı ağızdan çıkar. Ağız aynı zamanda besleyicidir.

- Hesap: besleyici ağzın ölçüsü (ısı ve hacim kuralı), potanın boyu, kalıp açı açı dikilirken içeri geçen metal, en büyük düşüş, ağızdaki hız (en çok 0,5 m/s), beş adımlık devirme programı, duvarın ve ağzın katılaşması, çevrim, devrilen kütle ve devirme momenti, itme kuvveti ve pim basıncı
- Kalıp: hareketli yarımın üstüne kulaklarıyla cıvatalanan eğimli tabanlı pota, sabit yarımda metalin taşmasını önleyen eşik, itici pimler ve plakaları, kılavuzlar, ayaklar, bağlama plakaları. Montaj metalin döküldüğü gibi yatık çizilir
- Bir yanında delik olan parçada, kokil kalıptaki gibi, silindirle çekilen yan maça
- Malzemeler kokil kalıptakilerle aynıdır

Donmadan dolmayacak ince duvar, hızlı ağız, yetmeyen besleme ve az eğik başlangıç söylenir. Sınırlar: tek göz; devirme tezgahı çizilmez, yalnız gereken moment ve adımlar verilir; momentte tezgahın tablaları yoktur; dolum sakin yüzey kabulüyle hesaplanır, akış benzetimi değildir. Başlangıç eğimi (10°), pota eğimi (45°), paylar ve en çok 30 °/s devirme hızı yaygın değerler ya da kendi seçimimizdir. Sonuç ön tasarımdır; imalattan önce bir kalıpçı denetlemelidir.

### Alçak basınçlı döküm

**Alçak Basınçlı Döküm Kalıbı** (`ALCAKBASINCKALIBI`) alüminyum parçayı okur ve kapalı fırındaki metalin hava basıncıyla alttan yükselip doldurduğu kalıbı kurar:

- Hesap: metali kalıba yükselten, kalıbı dolduran ve katılaşırken sıkıştıran basınçlar ile süreleri, en çok 0,5 m/s hızla dolduran ve en son donan yolluğun çapı, duvarın ve yolluğun katılaşma süresi, çevrim, kapama kuvveti, itme kuvveti, gereken soğutma havası
- Kalıp: alttaki sabit yarımda koni yolluk ve boruya oturan yolluk burcu, contası; üstteki hareketli yarımda erkek, itici pimler ve plakaları; iki yarımda hava kanalları ve rakorları; kılavuzlar, ayaklar ve bağlama plakaları. Montaj çalıştığı gibi, fırın altta kalacak biçimde çizilir
- Bir yanında delik olan parçada, kokil kalıptaki gibi, sabit yarımda silindirle çekilen yan maça
- Malzemeler kokil kalıptakilerle aynıdır

Sınırlar: tek göz ve tek yolluk; yan delik yalnız bir yanda ve tek maçayla çıkarılır, kum maça yoktur; fırın, boru ve hava devresi çizilmez. Basınç payı (1,2), yolluk modülü (duvarınkinin 1,2 katı), 5° koni, kaplama ve havanın 120 °C ısınması yaygın ya da seçilmiş değerlerdir; yolluktaki hız, parçanın ortalama kesitiyle bulunur; dolum ve gözenek benzetimi yapılmaz. Sonuç ön tasarımdır; imalattan önce bir kalıpçı denetlemelidir.

## Vakumla şekillendirme kalıpları

"Kalıp Araçları" sekmesindeki "Plastik" bölümünde **Vakum Kalıbı** (`VAKUMKALIBI`) açık modeldeki ince duvarlı, bir yanı açık parçayı (tepsi, kap, kapak) okur ve ısıtılmış plastik levhadan şekillendirme kalıbını kurar.

- Dişi ya da erkek kalıp seçilir; dişide parçanın dışı, erkekte içi kalıba değer. 1-4 göz yan yana dizilir
- Hesap: yüzey büyümesinden levha kalınlığı ve ortalama duvar, derinlik oranı, vakum deliklerinin çapı, yeri ve sayısı, havanın boşalma süresi, ısıtma ve soğuma süresi, soğutma gücü, su ve kanal yüzeyi, kalıptaki sıcaklık farkı, vakumun kuvveti
- Malzemeler: PS, ABS, PET-G, A-PET, PVC-U, PP, PE-HD, PC, PMMA
- Kalıp: duvar diplerine açılan, arkadan genişletilen vakum delikleriyle alüminyum kalıp, içinde taşıyıcı sütunlar bulunan vakum kutusu, conta, su kanalları ve rakorlar, vakum ağzı, levha çerçevesi, derin kaplarda itici takoz ve plakası

Az eğimli duvar, fazla derin kap ve yavaş boşalan kalıp söylenir. Sınırlar: girintili ve yan delikli parça reddedilir; çevredeki levhayı kesen kalıp kurulmaz; duvar kalınlığı ortalama olarak hesaplanır, köşelerdeki incelme benzetilmez; ısıtıcı, çerçevenin hareketi ve kıskaçlar makineye aittir; yüksek erkek kalıbın içine su kanalı açılmaz. Kalıptan çıkma sıcaklıkları, ısıl yayılım ve sütun aralığı yaygın değerler ya da kendi seçimimizdir. Sonuç ön tasarımdır; imalattan önce bir kalıpçı denetlemelidir.

## Dövme kalıpları

"Kalıp Araçları" sekmesindeki "Dövme" bölümünde **Dövme Kalıbı** (`DOVMEKALIBI`) açık modeldeki dövme parçayı okur ve sıcak dövme için kapalı kalıbını kurar. Model, eğimleri ve köşe yarıçaplarıyla dövülmüş parçanın kendisi olmalıdır.

- Hesap: çapak köprüsünün kalınlığı ve eni, çapak odası, çapak ve tufal kaybı, parçanın karmaşıklığı, dövme basıncı ve kuvveti, pres, takozun çapı ve boyu, uzun parçada kesit değişimi, kalıp duvarı ve lokma yüksekliği, lokmanın pabuca basıncı
- Malzemeler: C45, 42CrMo4, 16MnCr5, 1.4301, EN AW-6082, CuZn39Pb3
- Kalıp: çekme payı eklenmiş biçimiyle alt ve üst lokma, sütunlu pabuçlar, burçlar, cıvatalar ve alt itici. Parça çapağıyla gösterilir; delikler çapak kalınlığında bir zarla kapalı kalır

Eğimsiz yüzeyler, fazla uzun takoz ve önce haddelenmesi ya da çekilmesi gereken parça söylenir. Sınırlar: tek boşluk; ön kalıp ve şahmerdan kalıbı kurulmaz, yan delikli parça reddedilir, eğim kendiliğinden eklenmez. Paslanmaz, alüminyum ve pirincin çeliğe göre kuvvet oranları ile çekme payları yaygın değerlerdir. Metal akışı benzetilmez. Sonuç ön tasarımdır; imalattan önce bir kalıpçı denetlemelidir.

### Çapak kesme kalıbı

"Kurulacak kalıp" seçeneği bitirme vuruşundan önceki kalıpları da kurar; her biri aynı parçadan hesaplanan ayrı bir kalıptır:

- Ön dövme kalıbı: boşluk planda her yandan 0,5-1 mm dar, köprüdeki metali de alacak kadar (en çok % 15) yüksek, keskin köşeleri büyük yarıçaplı, çapağı daha kalındır. Takoz bitirme kalıbınınkidir. Parçada zaten yuvarlatılmış olan köşeler büyütülmez, resme not düşülür
- Ön şekil kalıbı: uzun parçada her kesite, parçanın ve çapağın orada istediği kadar metal veren döner çubuk ve bunu biçimleyen kalıp. Kısa parçada gerekmez. Ekseni eğri parçada çubuğun bükülmesi gerektiği söylenir; bükme kalıbı kurulmaz
- "Vuruş sırası" satırı parçaya hangilerinin gerektiğini söyler

**Çapak Kesme** (`CAPAKKALIBI`) dövülen parçanın çevresindeki çapağı alan kalıbı kurar. Dosyada dövme kalıbı varsa parça ve çapak ölçüleri ondan alınır, yoksa parça açık modelden okunur.

- Hesap: sıcak ya da soğuk kesme seçimi, kesilen çevre ve kalınlık, kesme kuvveti, pres, zımba ile ağız arasındaki boşluk, zımbanın parçaya basıncı, en az pres kursu, çapak hurdası
- Kalıp: üst yüzü parçanın biçiminde olan zımba, altı genişleyen kesme plakası, ayaklar üstünde sabit sıyırıcı, sütunlu pabuçlar. Parça alttan düşer, çapak plakanın üstünde kalır
- Parçanın sıcakken büyük olan ölçüsü kesme ağzına ve zımbaya eklenir

Sınırlar: delikleri kapatan zar bu kalıpta kesilmez, bunun için zar delme kalıbı kurulur; kademeli ayırma çizgisi desteklenmez. Boşluğun derinliğe göre dağılımı ve 900 °C'deki çelik dışındaki dayanımlar yaygın değerlerdir. Sonuç ön tasarımdır; imalattan önce bir kalıpçı denetlemelidir.

### Zar delme kalıbı

**Zar Delme** (`ZARDELMEKALIBI`) dövmede deliklerin içinde kalan ince zarı çıkaran kalıbı kurar. Çapağı alınmış parça için yapılır; dosyada dövme kalıbı varsa parça, malzeme ve zar kalınlığı ondan alınır.

- Hesap: sıcak ya da soğuk delme seçimi, kesilen çevre ve kalınlık, delme kuvveti, pres, her zımbadaki basınç, zımbanın burkulması, parçanın plakaya basıncı, en az pres kursu, zar hurdası
- Kalıp: parçanın alt biçimine göre işlenmiş taşıyıcı plaka, her delik için başlı bir zımba, zımba plakası, sertleştirilmiş basınç plakası, ayaklar üstünde sabit sıyırıcı, sütunlu pabuçlar. Bütün delikler tek vuruşta açılır
- Zımba deliğin zardaki ölçüsünden her yanda 0,2 mm küçüktür; parça, deliğin eğimli duvarının dışında kalan düz yüzeye oturur

Sınırlar: deliğin çevresinde oturacak yer kalmayan, birbirine çok yakın olan ya da zımbanın taşıyamayacağı kadar dar delikler gerekçesiyle reddedilir; çapak kesme ile birleşik kalıp kurulmaz. Zımba çeliğinin taşıdığı basınç ve 900 °C'deki çelik dışındaki dayanımlar yaygın değerlerdir. Sonuç ön tasarımdır; imalattan önce bir kalıpçı denetlemelidir.

## Ekstrüzyon kalıpları

"Kalıp Araçları" sekmesindeki "Ekstrüzyon" bölümünde **Ekstrüzyon Kalıbı** (`EKSTRUZYONKALIBI`) alüminyum profilin kesitini açık modelden ya da 2B çizimde seçili kapalı çizgilerden okur ve düz (solid) kalıbını kurar. Model, boyunca aynı kesitli, delinmemiş profil olmalıdır.

- Hesap: pres ve kovan, açıklık sayısı ve yerleri, ekstrüzyon oranı, akma gerilmesi, kalıp basıncı, kovan sürtünmesi ve kuvvet, çekme payı, et kalınlığına ve merkeze uzaklığa göre bölge bölge yatak boyları, kalıpta kalan dilin gerilmesi ve kalıp kalınlığı, takoz, çıkış hızı
- Alaşımlar: EN AW-6063/6060, 6005A, 6061, 6082, 7075
- Kalıp: besleme cebi, yataklar ve arkasındaki basamaklı boşluk, destek plakası, yastık, kalıp bileziği, kama, pim ve cıvatalar; yatak boyları kalıbın teknik resminde yazılıdır

Sınırlar: içinde kapalı boşluk olan boru ve kutu profiller için aşağıdaki köprülü kalıp açılır. Akma sabitleri yalnız 6063 için kaynaklıdır; öteki alaşımların dayanım oranları, pres ve takım ölçüleri, dilin izin verilen gerilmesi ve yatağın merkeze göre artışı yaygın değer ya da kendi seçimimizdir. Metal akışı ve sıcaklık benzetilmez; yataklar gerçekte ilk denemeden sonra düzeltilir. Sonuç ön tasarımdır; imalattan önce bir kalıpçı denetlemelidir.

### Köprülü (porthole) kalıp

**Köprülü Kalıp** (`KOPRULUKALIP`) boru, kutu ve en çok 8 boşluklu alüminyum profiller içindir. Takoz üst kalıbın köprülerinde bölünür, alt kalıbın kaynak odasında yeniden birleşir ve maça ile açıklık arasından çıkar.

- Hesap: pres ve kovan, port oranı, köprü sayısı, eni ve yüksekliği, köprülerin eğilme ve kesme gerilmesi, kaynak odası, maçanın boy/en oranı, portlardaki sürtünmeyle birlikte ekstrüzyon kuvveti, köprü altında ve port altında ayrı yatak boyları, takoz, profil boyu, çıkış hızı
- Kalıp: köprüleri ve maçasıyla üst kalıp, kaynak odası ve yataklarıyla alt kalıp, destek plakası, yastık, bilezik, kama, pim ve cıvatalar

Sınırlar: tek açıklık; metal akışı, kaynak yerinin dayanımı ve maçanın yana kaçması benzetilmez, bunlar için yalnız oranlar denetlenir. Kaynak odasının kovana göre derinliği, köprü eni ve 650 MPa'lık sınır yaygın değerlerdir. Sonuç ön tasarımdır; imalattan önce bir kalıpçı denetlemelidir.

## Toz metal kalıpları

"Kalıp Araçları" sekmesindeki "Toz Metal" bölümünde **Toz Presleme** (`TOZKALIBI`) açık modeldeki parçayı okur ve metal tozunu basan kalıbını kurar. Parça tek kalınlıkta ya da bir flanş ile bir göbekten oluşmalı, bütün duvarları pres yönüne paralel, delikleri boydan boya olmalıdır.

- Hesap: yoğunluktan basınç, pres, dolum oranı ve her basamağın dolum derinliği, en ince duvar, maça milinin inceliği, ortadaki basınç düşüşü, sıyırma kuvveti, genleşme ve sinterleme payı, zımba boşlukları, sıkı geçme bilezikte ve kalıp deliğinde gerilme
- Tozlar: demir, Fe-2Cu-0,8C, 316L, CuSn10
- Kalıp: sert metal ya da takım çeliği göbek, sıkı geçme bilezik, üst zımba, göbek ve flanş için ayrı alt zımbalar, her delik için maça mili, plakalar, sütunlar ve burçlar; basma sonundaki yeriyle gösterilir

Sınırlar: pah, radyus, eğim, kör delik ve ikiden çok basamak reddedilir. Basınç eğrisi yalnız demir tozu için üretici belgesindendir; öteki tozların değerleri, duvarda kalan basınç, pres dizisi ve izin verilen gerilmeler yaygın değer ya da kendi seçimimizdir. Köşeli boşlukta köşelerdeki gerilme yığılması hesaplanmaz. Presin sürücüsü, doldurma ayakkabısı ve sinterleme kurulmaz. Sonuç ön tasarımdır; imalattan önce bir kalıpçı denetlemelidir.
