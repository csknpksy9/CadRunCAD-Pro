# CADRUN

<picture><source media="(prefers-color-scheme: dark)" srcset="desktop/logo/cadrun-koyu-zemin.svg"><img src="desktop/logo/cadrun-acik-zemin.svg" alt="CADRUN" height="64"></picture>

Tarayıcıda çalışan, açık kaynaklı 2B çizim ve 3B katı modelleme programı. Aynı program masaüstünde de çalışır. Parça ve montajlarda dayanım, titreşim, burkulma ve ısı analizi yapar. CAM bölümü freze ve torna için takım yolu, simülasyon ve G-kodu üretir (Fanuc, Siemens, Mazak EIA/ISO, Heidenhain ve diğerleri).

## Kurulum

Gerekenler: Python 3.13, Node.js 22, Yarn 1.

```bash
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt      # Windows: .venv\Scripts\pip
cd frontend && yarn install && yarn build && cd ..
cd backend && ../.venv/bin/uvicorn server:app --port 8001
```

SolidWorks, CATIA ve NX dosyalarını açmak için ek olarak Rust 1.89 veya sonrasıyla `sh backend/cadmpeg.sh` çalıştırın (15-30 dakika sürer). Windows kurulumunda bu parça hazırdır.

Linux'ta analiz ağı için ek olarak `libglu1-mesa libxft2 libxcursor1 libxinerama1` paketleri gerekir.

Ardından http://localhost:8001 adresini açın.

Arayüzü geliştirirken sunucuyu açık bırakıp `frontend` klasöründe `yarn start` çalıştırın (http://localhost:3000).

## Masaüstü programı

Aynı arayüz ve 3B motoru tek bir pencerede, internetsiz çalışır (`desktop/main.py`). Windows kurulum dosyasını GitHub Actions'taki `windows` işi üretir ve kurup dener. Windows 10/11 ve WebView2 gerekir; WebView2, Windows 11 ile birlikte gelir.

Sürüm numaralarının anlamı ve her sürümün getirdikleri: [SURUMLER.md](SURUMLER.md).

Kendiniz derlemek için, `frontend` klasöründe `yarn build` çalıştırdıktan sonra:

```bash
pip install -r desktop/requirements.txt
pyinstaller desktop/cadrun.spec      # sonuç: dist/CADRUN
```

## Dosya türleri

| | Açar | Kaydeder |
| --- | --- | --- |
| 2B | CADRUN (eski KADRAN ve OCAD), DWG, DXF, DWT, DWS, yedekler (BAK, SV$), PDF, AI (PDF uyumlu), SVG, PLT/HPGL, nokta listesi (CSV, TXT, XYZ), PNG/JPG/BMP/GIF/WebP | CADRUN, DWG ve DWT (2000-2018), DXF (R12-2018), PDF, SVG, PLT, PNG |
| 3B | STEP (parça ve montaj), IGES, BREP, FreeCAD (FCStd) | STEP, IGES, BREP |
| Başka programların 3B dosyaları | SolidWorks (SLDPRT, SLDASM), CATIA V5 (CATPart, CATProduct), NX (PRT), Parasolid (X_T, X_B), Inventor, Solid Edge, Rhino, ACIS | |
| Üçgen ağ | STL, 3MF, OBJ, PLY, GLTF/GLB, AMF, DAE, FBX, 3DS, WRL, VTK, OFF | STL, 3MF, OBJ, PLY, GLB |

Başka programların dosyaları üreticilerin yayımlamadığı biçimlerdir; [cadmpeg](https://crates.io/crates/cadmpeg) ile okunur ve her dosya açılmayabilir. Ölçülü katılar gelir, komut geçmişi (ağaç) gelmez.

- Gerçek dosyalarla denenenler: üç SolidWorks montajı, iki NX parçası, on dört CATIA parçası (biri üç yüzeyi eksik açılıyor) ve üç CATIA montajı. Parasolid yalnız üretilmiş deneme dosyalarıyla denendi. Inventor, Solid Edge, Rhino ve ACIS denenmedi.
- Okuyucunun eksik bıraktığı yüzeyleri `backend/native_mend.py` tamamlar. Yalnız çevresinden hesaplanan yüzey varsa program bunu açılışta söyler.
- CATIA montajının (CATProduct) düzeni üç örnekten çözüldü (biri 2002, ikisi V5R21); başka sürümlerin montajları açılmayabilir. O zaman STEP olarak alınmalıdır.
- Montajın parçaları ayrı dosyalardaysa montajla birlikte seçilmeli ya da hepsi bir ZIP'e konmalıdır.
- Açılmayanlar: CATIA çizimleri (CATDrawing), SolidWorks çizimi (SLDDRW), eski NX biçimleri. Bunlar STEP, DWG ya da DXF olarak alınmalıdır.

## Analiz

**Simülasyon** sekmesi 3B parçayı veya montajı sonlu elemanlarla (on düğümlü dörtyüzlü, ince parçalarda istenirse kabuk) çözer:

- Statik dayanım: yer değiştirme, gerilme, emniyet katsayısı, mesnet tepkileri, montajda yapışık, sürtünmesiz veya sürtünmeli temas
- Statik dayanımda istenirse kalıcı şekil değiştirme (akma eğrisi, yük kalkınca kalan şekil) ve büyük yer değiştirme
- Düşürme ve çarpma: sert zemine çarpan parçada zamana göre gerilme, çarpma kuvveti, kalıcı ezilme, geri sıçrama
- Doğal frekans, titreşen yük, burkulma, yorulma, kalıcı ve zamana bağlı ısı, ısıl gerilme
- Sonuçta renkli görünüm, şekil büyütme, canlandırma, kesit, değer okuma ve HTML rapor

Sınırları:

- Temasta yüzeyler birbirinin üstünde ancak az kayabilir; başta birbirine değmeyen yüzler temas etmez.
- Kabuk elemanlar statik dayanım, doğal frekans ve burkulmada çalışır; kalıcı şekil değiştirme ve büyük yer değiştirmeyle birlikte kullanılamaz. Et kalınlığı her yerde aynı olmalıdır. Ayrı gövdeler kabukta birbirine bağlanmaz.
- Düşürmede zemin düz, sert ve sürtünmesizdir; parça eksenlerden biri yönünde düşer. Malzemenin hızlı yüklemede sertleşmesi ve kopma hesaplanmaz.
- Kiriş elemanı, cıvata bağlantısı ve kauçuk gibi çok uzayan malzemeler yoktur.
- Sonuçlar elle hesaplanabilen örneklerle karşılaştırıldı, başka bir analiz programıyla karşılaştırılmadı. Hazır malzeme değerleri yaklaşık tipik değerlerdir.

**Analiz Hazırlığı** sekmesi geometriyi denetler, küçük delik ve kavisleri ayıklar, yük bölgesi için yüzleri böler.

Sınırlar: hesap doğrusaldır; plastik şekil değiştirme, büyük yer değiştirme, sürtünme, çarpma, kabuk ve kiriş elemanları yoktur. Hazır malzeme değerleri tipik değerlerdir; kendi malzemenizin değerlerini girin. Sonuçlar elle hesaplanabilen örneklerle doğrulanır (`backend/tests/test_simulate.py`), ama tasarım onayının yerini tutmaz.

## Makine elemanları

"Makine Elemanları" sekmesinde 66 hesap vardır: mil, yatak, geçme, cıvata, perçin, kaynak, düz, konik ve sonsuz vidalı dişli, kayış, zincir, kaplin, kavrama, fren, volan, yay, mukavemet, yorulma, vinç ve halat, mengene. Değerleri yazdıkça sonuç, denetimler, hesap adımları ve kaynak görünür; hesaplar çizimle birlikte saklanır, rapor olarak kaydedilir.

- Mil, kama, rulman, cıvata, dişli (gerçek evolvent dişli, helis dahil) ve yaylar tek düğmeyle 3B model olur. Hesap değişince "Modeli güncelle" aynı özellikleri yeniler, üzerlerine eklediğiniz işlemler kalır.
- Mil modelde çift tıklanınca kademe boyları, çapları ve toplam boyu üzerinde yazar ve oradan değişir. Bir kademenin boyu değişince toplam boyun değişmesi ya da sabit kalması ve farkı alan kademe seçilir. Kama yuvaları, aynı eksendeki rulmanlar ve hesaptaki yatak ve yük yerleri birlikte kayar; kademesine sığmayan yuva ve kendisiyle kesişen kesit bildirilir.
- Mil kademelerine yazılan geçmeler (k6, h6) modele 3B tolerans olarak yazılır; CAM sekmesindeki Toleranslı Plan bunları okur. Tornada her çap kendi toleransının ortasına işlenir: Ø30 k6 için Ø30,0085, Ø35 h6 için Ø34,992. "Toleransları Çizime Aktar" aynı toleransları teknik resimdeki çap ölçülerine yazar.
- Mil hesabı, çözülmüş statik analizle yan yana gösterilir.
- "Projelerim" altındaki 19 proje (mengene, köprülü, monoray, kollu döner ve kule vinç takımı, palanga, çekme vinci, asansör kasnağı, konik dişli, sonsuz vida, kayış tahrikleri, kaplinler, yatak, volan) hesaptan parça parça kurulan bir 3B montaj olur.
- Her proje ve her parça kendi sekmesinde kurulur, açık çizim değişmez. Var olan modelin yanına koymak için hesap penceresinde "Açık çizime ekle" seçilir. Daha önce kurulmuş bir model kendi yerinde güncellenir.
- "Teknik resim" düğmesi her parça için ölçüleri, ISO geçmeleri, geometrik toleransları, yüzey işaretleri ve anteti hazır bir pafta, montaj için poz numaralı parça listesi olan bir pafta çizer. "2B çizim" aynı resimleri çizim alanına gerçek ölçüde koyar.
- Konik ve sonsuz vidalı dişlilerin dişleri modelde açılmaz, diş verileri resimdeki tablodadır. Halat kanalları halka olarak, kanca yaklaşık biçimiyle çizilir. Vinçlerin baş kirişi, yürütme ve döndürme tahriki tasarlanmaz.

Hesaplar yayımlanmış bağıntılardan yazılmıştır ve tasarım tahminidir; standartların tam denetiminin yerine geçmez. Rulman yük sayıları ve dişli malzemesi dayanımları tipik katalog değerleridir, seçtiğiniz üreticinin değerleriyle denetleyin. Kaldırma makineleri ön tasarımdır; yapılmadan önce yetkili bir mühendisin onayı gerekir.

## İsteğe bağlı bulut kaydı

Program bu ayarlar olmadan da çalışır; çizimler tarayıcıda saklanır ve `.cadrun` olarak indirilir. Google ile giriş ve bulut projeleri için `backend/.env` dosyasına şunlar yazılır:

```
MONGO_URL=...
DB_NAME=cadrun
CLERK_PUBLISHABLE_KEY=...
CLERK_SECRET_KEY=...
```

Arayüz sunucudan ayrı bir adreste duruyorsa o adres `CORS_ORIGINS` ile bildirilir; bildirilmeyen sitelerin istekleri reddedilir.

## Gizlilik

- Program ölçüm, reklam ya da izleme kodu içermez. Çizimler bilgisayarda kalır.
- Masaüstü programının motoru yalnız aynı bilgisayardan ve yalnız programın kendi penceresinden gelen istekleri yanıtlar.
- Sayfa, sunucusundan başka bir adrese bağlanamaz; bunu tarayıcı uygular (Content-Security-Policy, `backend/server.py`).
- Tek istisna, sunucuyu kuranın açtığı isteğe bağlı bulut kaydıdır: oturum Clerk ile açılır, giriş yapan kullanıcının kaydettiği çizimler o kurulumun veritabanına yazılır. Windows programında bu özellik kapalıdır.

## Testler

```bash
cd frontend && yarn lint && CI=true yarn test
cd backend && ../.venv/bin/python -m pytest     # sunucu 8001 portunda açıkken
```

## Klasörler

- `frontend/src/cad`: çizim çekirdeği, komutlar, dosya okuma ve yazma
- `backend`: OpenCASCADE ile katı model, STEP/IGES/DXF okuma, 3B modelden 2B görünüş ve kesit çıkarma, analiz (`simulate.py`, `fem.py`, `meshing.py`, `nonlinear.py`, `thin.py`, `shells.py`, `impact.py`)
- `backend/cam`: takım yolları (freze, torna) ve kumandaların G-kodu çıktısı
- `dwg`: DWG dosyalarını DXF'e ve geri çeviren Rust kodu, derlenmişi `frontend/public/dwg` içinde
- `desktop`: masaüstü penceresi, kurulum dosyası ve paket denemesi

## Lisans

GNU General Public License sürüm 3 veya sonrası (`GPL-3.0-or-later`). Ayrıntı: [LICENSE](LICENSE).

Programla birlikte gelen başkalarına ait parçalar kendi lisanslarıyla dağıtılır:

| Parça | Ne için | Lisans |
| --- | --- | --- |
| [acadrust](https://crates.io/crates/acadrust) | DWG okuma ve yazma | MPL-2.0 |
| [ACadSharp](https://github.com/DomCR/ACadSharp) | acadrust'ın dayandığı DWG kodu | MIT |
| [cadmpeg](https://crates.io/crates/cadmpeg) | SolidWorks, CATIA, NX dosyalarını okuma (ayrı program olarak) | Apache-2.0 |
| [ezdxf](https://github.com/mozman/ezdxf) | DXF okuma ve yazma, tarama desenleri | MIT |
| [pdfminer.six](https://github.com/pdfminer/pdfminer.six) | PDF okuma | MIT |
| [Shapely](https://github.com/shapely/shapely) (GEOS ile) | CAM: düzlemde ofset ve birleştirme | BSD-3-Clause (GEOS: LGPL-2.1) |
| [Gmsh](https://gmsh.info) | analiz ağı | GPL-2.0 veya sonrası |
| [PyAMG](https://github.com/pyamg/pyamg) | analiz denklemlerinin çözümü | MIT |
| [Liberation](https://github.com/liberationfonts/liberation-fonts) yazı tipleri | metin stilleri | SIL OFL 1.1 |
