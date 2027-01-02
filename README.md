<div align="center">

<picture><source media="(prefers-color-scheme: dark)" srcset="desktop/logo/cadrun-koyu-zemin.svg"><img src="desktop/logo/cadrun-acik-zemin.svg" alt="CADRUN" height="84"></picture>

**Çizimden tezgaha tek program: açık kaynaklı CAD, CAE ve CAM**

[![test](https://github.com/csknpksy9/CadRun-Pro/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/csknpksy9/CadRun-Pro/actions/workflows/test.yml)
[![windows](https://github.com/csknpksy9/CadRun-Pro/actions/workflows/windows.yml/badge.svg?branch=main)](https://github.com/csknpksy9/CadRun-Pro/actions/workflows/windows.yml)
[![Sürüm](https://img.shields.io/github/v/release/csknpksy9/CadRun-Pro?label=s%C3%BCr%C3%BCm&color=00b8d4)](https://github.com/csknpksy9/CadRun-Pro/releases/latest)
[![GPL-3.0](https://img.shields.io/badge/lisans-GPL--3.0-blue)](LICENSE)

**[Windows, Mac, Linux ve Android için indir](https://github.com/csknpksy9/CadRun-Pro/releases/latest)** · [Eğitim kitabı](frontend/public/manual/cadrun-tr.pdf) · [Videolar](https://github.com/csknpksy9/CadRun-Pro/tree/videolar) · [Özellikler](docs/OZELLIKLER.md) · [Sürüm geçmişi](SURUMLER.md) · [English](README.en.md)

<img src="docs/resimler/freze-simulasyonu.gif" alt="CADRUN'da bir flanşın freze simülasyonu: ham blok adım adım işleniyor" width="880">

</div>

CADRUN ile parçayı çizer, üç boyutlu tasarlar, dayanımını hesaplar, teknik resmini alır, kalıbını kurar ve CNC programını yazarsınız. Hepsi aynı pencerede ve aynı dosya üzerinde olur. Ücretsizdir, internetsiz çalışır, hesap açmanızı istemez ve çizimlerinizi bilgisayarınızdan dışarı göndermez. Arayüzü Türkçe, İngilizce ve Almancadır.

## Neler yapar?

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/resimler/2b-cizim.png" alt="Ölçülendirilmiş bir plakanın 2B çizimi">
<h3>2B çizim</h3>
AutoCAD ve ZWCAD kullananların tanıyacağı komutlar, katmanlar, bloklar ve komut satırı. DWG ve DXF açar, kaydeder. Bir ölçünün değerini değiştirince geometri de değişir.
</td>
<td width="50%" valign="top">
<img src="docs/resimler/3b-parca.png" alt="Flanşın 3B modeli ve model ağacı">
<h3>3B tasarım ve montaj</h3>
Taslaktan katıya, geçmişi düzenlenebilen parçalar. Yüzey, sac levha ve profil araçları; ilişkili montajlar ve çakışma denetimi. Metrik, G, NPT, UNC/UNF, trapez ve daha birçok diş standart ölçüleriyle hazırdır.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/resimler/teknik-resim.png" alt="Mengenenin antetli ve parça listeli montaj resmi">
<h3>Teknik resim</h3>
Modelden görünüşler ve her türlü kesit: tam, yarım, kademeli, döndürülmüş, kısmi. ISO toleransları, yüzey işaretleri, firma logolu antet ve parça listesi. Modele yazılan toleranslar paftaya gelir. PDF, DWG ve DXF çıktısı.
</td>
<td width="50%" valign="top">
<img src="docs/resimler/torna.png" alt="Kademeli bir milin torna simülasyonu">
<h3>Üretim (CAM)</h3>
Freze, torna ve çok görevli tezgahlar için kendiliğinden işlem planı, simülasyon ve G-kodu: Fanuc, Siemens, Heidenhain, Mazak EIA/ISO, LinuxCNC, GRBL. Parçanın çevrilip yeniden bağlanmasını da planlar, kesme kuvvetinde ne kadar esnediğini hesaplar. Mazatrol dosyası (.PBQ) okur ve yazar.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/resimler/analiz.png" alt="Bir braketin gerilme dağılımı">
<h3>Dayanım analizi (CAE)</h3>
Sonlu elemanlarla dayanım, doğal frekans, titreşim, burkulma, yorulma, ısı, düşürme ve çarpma. Temas, sürtünme, ön yüklü cıvata, kiriş, kauçuk ve kalıcı şekil değiştirme hesaba girer.
</td>
<td width="50%" valign="top">
<img src="docs/resimler/akis.png" alt="Bir su bloğunun kanallarında akış çizgileri ve hız">
<h3>Parça içinden akış</h3>
Bir bloğun, vananın ya da soğutma kanalının içinden geçen su, yağ veya hava: basınç kaybı, her ağzın debisi ve akış çizgileri. Program içerideki boşluğu kendisi bulur.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/resimler/kalip-dolumu.gif" alt="Plastik bir kutu kapağının kalıpta dolması">
<h3>Plastik kalıp dolumu</h3>
Eriyiğin kalıbı nasıl doldurduğunu, gereken basıncı, birleşme izlerini ve hava kalan yerleri gösterir; soğuma süresini, çekmeyi ve çarpılmayı hesaplar.
</td>
<td width="50%" valign="top">
<img src="docs/resimler/dokum.png" alt="Döküm bir kapağın katılaşma süreleri ve sıcak noktası">
<h3>Metal döküm</h3>
Kum, kokil ve basınçlı dökümde metalin kalıbı doldurması ve katılaşması: soğuk kalan yerler, sıcak noktalar, çekinti boşluğu beklenen bölgeler.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/resimler/sac-metal-kalip.png" alt="Hesaptan kurulmuş bükmeli adımlı kalıp">
<h3>Sac metal kalıpları</h3>
Sac parçayı modelden okur, hesabını yapar ve kalıbı bütün elemanlarıyla kurar: kesme, hassas kesme, kombine, bükme, kenar kıvırma, yuvarlama, çekme ve adımlı kalıp.
</td>
<td width="50%" valign="top">
<img src="docs/resimler/enjeksiyon-kalibi.png" alt="İki gözlü enjeksiyon kalıbının patlatılmış görünüşü">
<h3>Plastik, döküm ve dövme kalıpları</h3>
Aynı yolla enjeksiyon kalıbı (yan maçalı, üç plakalı, sıcak yolluklu, 16 göze kadar), presleme, şişirme ve vakum; basınçlı, alçak basınçlı, kokil ve devirmeli döküm; dövme, ekstrüzyon ve toz metal kalıpları.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/resimler/makine-projeleri.png" alt="Hazır makine projeleri: mengene, vinçler, tahrikler">
<h3>Makine elemanları</h3>
Mil, rulman, dişli, cıvata, yay, kayış ve daha fazlası için 66 hesap; mengeneden köprülü vince 19 hazır proje. Hesap tek düğmeyle 3B modele ve teknik resme dönüşür.
</td>
<td width="50%" valign="top">
<img src="docs/resimler/maliyet.png" alt="Parça başına maliyet ve karbon hesabı">
<h3>Maliyet</h3>
İşlem planındaki sürelerden ve malzemeden parça başına maliyeti ve karbon ayak izini hesaplar, adet arttıkça nasıl düştüğünü gösterir.
</td>
</tr>
</table>

<img src="docs/resimler/arayuz.png" alt="CADRUN penceresi: üstte çalışma alanları, ortada bir flanşın freze takım yolları, sağda işlem planı">

## İndirme ve kurulum

### Windows

1. [Son sürüm](https://github.com/csknpksy9/CadRun-Pro/releases/latest) sayfasından `CADRUN-Kurulum-….exe` dosyasını indirin (yaklaşık 300 MB).
2. Çalıştırın. Yönetici izni gerekmez.
3. Kurulum dosyası henüz imzalı olmadığı için Windows bir uyarı gösterebilir. "Ek bilgi", ardından "Yine de çalıştır" ile devam edebilirsiniz.

Windows 10 veya 11 (64 bit) gerekir.

### Mac

1. [Son sürüm](https://github.com/csknpksy9/CadRun-Pro/releases/latest) sayfasından `CADRUN-Kurulum-…-Mac.dmg` dosyasını indirip açın, CADRUN'u yanındaki Applications klasörüne sürükleyin.
2. CADRUN'u açın. Apple'ın ücretli geliştirici imzası olmadığı için macOS ilk seferde programı açmaz. "Bitti" ile kapatın (çöp sepetine taşımayın).
3. Sistem Ayarları > Gizlilik ve Güvenlik sayfasının altında CADRUN satırındaki "Yine de Aç" düğmesine basın ve parolanızla onaylayın. Bu yalnız bir kez gerekir.

Apple Silicon işlemcili (M1 ve sonrası) bir Mac ve macOS 14 veya sonrası gerekir. Intel işlemcili Mac'ler için hazır paket yoktur. Kısayollarda Ctrl yerine ⌘ kullanılır. İzleme dörtgeninde iki parmakla kaydırmak veya parmakları açmak yakınlaştırır; 2B çizimde Shift ile iki parmak görünümü kaydırır.

### Linux

[Son sürüm](https://github.com/csknpksy9/CadRun-Pro/releases/latest) sayfasında iki paket vardır (64 bit, x86).

**Ubuntu 22.04, Debian 12, Pardus 23, Linux Mint 21 ve sonrası:** `CADRUN-Kurulum-…-Linux.deb` dosyasını indirip çift tıklayın ya da indirdiğiniz klasörde şunu çalıştırın:

```bash
sudo apt install ./CADRUN-Kurulum-*-Linux.deb
```

Program menüde CADRUN adıyla görünür. Yeni sürüm aynı yolla üstüne kurulur; `sudo apt remove cadrun` kaldırır.

**Fedora, openSUSE, Arch ve diğerleri:** `CADRUN-Kurulum-…-Linux.AppImage` dosyası kurulmadan da çalışır. İlk satır çalıştırma izni verir, ikincisi programı menüye ekler (`--uninstall` çıkarır):

```bash
chmod +x CADRUN-Kurulum-*-Linux.AppImage
./CADRUN-Kurulum-*-Linux.AppImage --install
```

### Android

1. Telefon ya da tabletinizde [son sürüm](https://github.com/csknpksy9/CadRun-Pro/releases/latest) sayfasından `CADRUN-…-Android.apk` dosyasını indirip açın.
2. Android, mağaza dışından gelen dosya için bir kez izin ister: "Ayarlar" düğmesiyle tarayıcınıza izin verip geri dönün, "Yükle"ye basın.

Android 8 ve sonrası, güncel "Android System WebView" ve en az 4 GB bellek gerekir. 3B motoru cihazın içinde çalışır; programın internete çıkma izni yoktur. Ayrıntılar: [telefon ve tablet](docs/OZELLIKLER.md#telefon-ve-tablet).

iPhone ve iPad sürümü aynı koddan derlenir, hazır paketi henüz yoktur: Apple, dağıtım için ücretli geliştirici üyeliği ister. Mac'i olanlar [kendisi derleyebilir](mobile/README.md).

Arayüz Türkçe, İngilizce ve Almancadır. Bütün modülleri anlatan resimli [eğitim kitabı](frontend/public/manual/cadrun-tr.pdf) ve [44 kısa videosu](https://github.com/csknpksy9/CadRun-Pro/tree/videolar) Türkçedir. Kısa kılavuz öteki dillerdedir: [English](frontend/public/manual/cadrun-en.pdf), [Deutsch](frontend/public/manual/cadrun-de.pdf), [Español](frontend/public/manual/cadrun-es.pdf).

## Dosya türleri

| | Açar | Kaydeder |
| --- | --- | --- |
| **2B** | DWG, DXF, PDF, SVG, PLT ve resimler | DWG, DXF, PDF, SVG, PLT, PNG |
| **3B** | STEP, IGES, BREP, FreeCAD | STEP, IGES, BREP |
| **Diğer CAD programları** | SolidWorks (parça, montaj, teknik resim), CATIA V5, NX, PTC Creo, Inventor, Fusion, Rhino, SketchUp, Parasolid (X_T, X_B) | |
| **Elde örneği olmayanlar** | Solid Edge, ACIS, Shapr3D ve birkaçı daha: okuyucusu var, henüz denenmedi | |
| **Üçgen ağ** | STL, 3MF, OBJ, PLY, GLB ve diğerleri | STL, 3MF, OBJ, PLY, GLB, USD |

Başka programların parçaları ölçülü katı olarak gelir, komut geçmişi gelmez; her dosya açılmayabilir. SolidWorks teknik resmi son kaydedilen görüntüsüyle açılır. Hangi dosyalarla denendiği [özellikler sayfasında](docs/OZELLIKLER.md#dosya-türleri) yazılıdır.

## Bilmeniz gerekenler

CADRUN genç ve hızla gelişen bir programdır; sürüm numarası bu yüzden 0 ile başlar.

- G-kodu çıktıları henüz gerçek bir tezgahta denenmedi. İlk çalıştırmayı parçasız ve boşta yapın.
- Analiz sonuçları, elle hesaplanabilen örneklerle otomatik olarak denetlenir; yayımlanmış üç NAFEMS örneğinde fark %1,5'in altındadır. Ticari bir programla yan yana karşılaştırma henüz yapılmadı.
- Akış, kalıp dolumu, çarpılma ve metal döküm hesapları bilinen formüllerle ve yayımlanmış örneklerle denetlenir, gerçek bir kalıptaki ölçümle henüz karşılaştırılmadı. Tasarımları birbiriyle karşılaştırmak için kullanın, kararı deneme basımıyla doğrulayın.
- Makine elemanı ve kalıp hesapları ön tasarımdır. İmalattan önce yetkili bir mühendis denetlemelidir.

Her bölümün kapsamı: [docs/OZELLIKLER.md](docs/OZELLIKLER.md).

## Gizlilik

Programda ölçüm, reklam ya da izleme kodu yoktur; çizimleriniz bilgisayarınızda kalır. Masaüstü programının motoru yalnız kendi penceresine yanıt verir, sayfa kendi sunucusundan başka bir adrese bağlanamaz (Content-Security-Policy). Tek istisna, sunucuyu kendisi kuranların açabildiği [isteğe bağlı bulut kaydıdır](docs/GELISTIRME.md#isteğe-bağlı-bulut-kaydı); masaüstü programında kapalıdır.

Program, yapılan işlemleri ve hataları bilgisayarınızdaki bir günlüğe yazar. Günlük hiçbir yere kendiliğinden gönderilmez; içinde dosya ve parça adları, klasörler ve çizimin içeriği bulunmaz. **Yardım > Sorun Bildir** onu gösterir, isterseniz dosya olarak kaydedip paylaşırsınız.

Windows'ta pencereyi Microsoft'un WebView2 bileşeni çizer. Bu bileşen kendi başına Microsoft'a ayar ve güncelleme sorar, çökerse döküm gönderir; CADRUN bunları kapatır ([`desktop/quiet.py`](desktop/quiet.py)) ve her kurulum paketi, bileşenin dışarıya istek göndermediği denenerek hazırlanır. Linux'taki pencere bileşeni (Qt WebEngine) aynı yolla denenir. WebView2'nin güncelleyicisi ve Windows'un tanılama verisi Windows'a aittir, CADRUN onları değiştirmez. Linux ve Mac paketleri de sistem düzeyinde ölçüldü: Linux'ta program dışarı bağlanmaz; Mac'te programın penceresi macOS'un tehlikeli site listesi servisini (Safe Browsing) çağırmaz, macOS bu listeleri kendisi indirebilir.

## Katkı

Hata bildirmek, öneri yapmak ya da kod göndermek için [katkı rehberine](CONTRIBUTING.md) bakın. En değerli katkı, programı kendi parçanızla deneyip sonucu yazmanızdır: [hata bildir](https://github.com/csknpksy9/CadRun-Pro/issues/new?template=hata.yml) · [öneri yaz](https://github.com/csknpksy9/CadRun-Pro/issues/new?template=oneri.yml).

Kaynak koddan çalıştırma, testler ve klasör yapısı: [docs/GELISTIRME.md](docs/GELISTIRME.md).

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
