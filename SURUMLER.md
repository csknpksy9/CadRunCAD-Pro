# Sürüm geçmişi

Numara üç haneden oluşur, örneğin 0.17.4:

- **Birinci hane** program tamamlanmış sayıldığında 1 olur. O zamana kadar 0'dır.
- **İkinci hane** ana programa giren büyük geliştirmeleri sayar. İlk sürüm 0.0 kabul edildi.
- **Üçüncü hane** aradaki düzeltme ve küçük eklemelerdir, kurulum hazırlanırken kendiliğinden artar.

26 Aralık 2026'ya kadar numara elle yazılıydı ve bütün kurulumlarda 0.2.0 görünüyordu. Aşağıdaki numaralar geçmişe bakılarak sonradan verildi.

| Sürüm | Tarih (2026) | Getirdiği |
| --- | --- | --- |
| 0.97 | 2 Ocak 2027 | Adımlı kalıplarda çok bükümlü parçalar (şapka, Z, basamak): uçtan tabana doğru, aşağı ve yukarı, her kademe ayrı istasyonda. Yeni Çekmeli Adımlı Kalıp: silindirik kap şeritte köprülerle bağlı kalarak kademe kademe çekilir, delinir ve ayrılır; vuruşta bir ya da iki kap |
| 0.93 | 2 Ocak 2027 | İşlem Planı: derin delik, matkabın en kısa kaldığı uçtan tek seferde delinir; oradan da çapının sekiz katını geçiyorsa işlem uyarıyla kalır. Plan bitince işlenmeden kalan her yer nedeniyle panele yazılır. Duvar finişi yalnız duvarın durduğu yükseklikte gezer ve kabanın boşalttığı yere hızlı iner; derin parçalarda süre belirgin kısalır |
| 0.92 | 2 Ocak 2027 | Fusion dosyaları (F3D) açılır; SketchUp ve Fusion'da gizlenmiş gruplar getirilmez; Creo, Inventor ve Parasolid'den daha çok parça eksiksiz kapalı katı olarak gelir; içinde montaj olan Parasolid dosyası montaj olarak açılır ve büyük kalıplar çok daha kısa sürede gelir |
| 0.91 | 2 Ocak 2027 | Dosyadan diş ve tolerans: dış diş parçanın dış çapından ve yanındaki çıkış kanalından (DIN 76) tanınır, kanal dibi diş sayılmaz, hatve kesin değilse adaylar sorulur. Omuz dibi kanalı (DIN 509) adıyla bulunur. Dosyada tolerans yoksa program bunu söyler; resimdeki tolerans ve dişler "Resimdeki Ölçüler" penceresinden tek tek yazılır |
| 0.90 | 2 Ocak 2027 | İşlem Planı'nda süre: iki yarım yüzlü delikler ve boru duvarındaki küçük delikler artık frezeyle değil matkapla açılır, küçük silindirik havşalar kendi çapında takımla dalınarak işlenir. Derin cepleri kalın freze tabana kadar boşaltır, yüksek duvarların finişi daha kalın frezeyle yapılır. Esneme hesabı finişte kalan gerçek talaş payını kullanır ve pasoyu yalnız esneyen cepte küçültür, ikinci bağlamaya kalan yerleri dolu sayar. Diş, seçilen yüze istenen boyda çekilir ve boş bırakılınca ilk kanalda biter; elle verilen diş yeni planda korunur. Tornada eksendeki küçük delikler matkapla bırakılmaz, raybayla ya da ince barayla ölçüsüne getirilir. İnce parçada tornalanan kanallar "işlenmedi" sayılmaz, ham çubuğun esnemesi bitmiş parçanınki gibi hesaplanmaz |
| 0.89 | 2 Ocak 2027 | Hazır genel paftalar: ANSI A, B, C, D ve E listeden seçilir, logo ve firma adı alanı kullanıcınındır; eklenen şablonlarda ağırlık, şablonun yazdığı birimde çıkar |
| 0.88 | 2 Ocak 2027 | İşlem Planı süreyi kısaltır: karşı uçtan kısa takımla işlenen derin delik ve cepler ikinci bağlamaya kalır, geniş delik büyük matkap ve kalın barayla açılır, boş yerde kesme ve her turda yeniden dalma kalktı, dar köşe isteyen cebi önce kalın takım boşaltır. Her bağlamada bütün kaba işler önce, finiş en sonda yapılır. Çok yönlü parçalarda plan donmadan, birkaç kat hızlı hazırlanır; panel hangi adımda olduğunu gösterir ve Durdur ile kesilir. Çapının sekiz katından uzun takım isteyen yer, karşı uçtan daha kısa takımla işlenebiliyorsa ikinci bağlamaya geçer. Küçük delikler için ince bara yapılıp kütüphaneye eklenir. Çekilemeyen diş nedeniyle birlikte yazılır. Paso miktarı 0,01 mm adımla ve paso paso elle verilir; yeni planda korunur |
| 0.87 | 2 Ocak 2027 | SolidWorks pafta şablonları (.slddrt) Teknik Resim'de listeden seçilir; şablonlar kullanıcının bilgisayarında kalır |
| 0.86 | 2 Ocak 2027 | Deliğin ölçüsü ile geometrik toleransı tek okta alt alta yazılır, dağınık olanlar bir düğmeyle toplanır; düzenlenebilir genel tolerans tablosu |
| 0.85 | 2 Ocak 2027 | Telefon ve tablet: parmağa uygun yeni yerleşim; SolidWorks, CATIA, NX, Parasolid ve benzeri dosyalar cihazda da açılır; dosya yöneticisinden "CADRUN ile aç"; açılamayan dosyanın nedeni ekranda yazar |
| 0.84 | 2 Ocak 2027 | Akıllı Ölçü eğik çizgide imlecin yerine göre yatay, dikey ya da paralel ölçü verir; değeri değişince uç yalnız o yönde gider |
| 0.83 | 1 Ocak 2027 | İç akış analizi: parçanın içinden geçen su, yağ veya havanın basınç kaybı, hızı, izlediği yol ve çıkışlara dağılımı. Kalıp dolumunda ütüleme, girişin donma anı, soğuma çekmesi ve çarpılma; PC, POM, HDPE ve cam elyaflı PA6 hazır değerleri. Aynı çapta iki delik içeride kesişince gövdenin bozuk sayılması düzeltildi |
| 0.82 | 1 Ocak 2027 | Konik boru dişleri (Rc, R, NPT) modelde gerçek konik diş olarak açılır, paftada eğik çizgiyle çizilir, tornada konisiyle birlikte işlenir ve Mazatrol listesine yazılır. Kılavuza sığmayan büyük konik ve trapez iç dişler diş frezesiyle planlanır |
| 0.81 | 1 Ocak 2027 | Plastik enjeksiyon kalıbında geri itme yayı, iki eksende yan maça, 8 ve 16 göz, bütün gözlere tek lokma, basamaklı ayırma yüzeyi. Dövmede bitirme kalıbından önceki ön şekil ve ön dövme kalıpları. Basınçlı dökümde 4 ve 6 göz. Kulplu bidon için şişirme kalıbı |
| 0.80 | 1 Ocak 2027 | İşlem Planı, iki bağlama isteyen parçada aynaya yakın frezelemeleri ikinci bağlamaya bırakır: takım ayaklara yaklaşmaz, parça ilk bağlamada aynanın önünde dolu kalır. Plan, parçanın kesme ve sıkma kuvvetinde ne kadar esnediğini hesaplar; fazla esneyen işlemde pasoyu azaltır |
| 0.79 | 1 Ocak 2027 | Paftada ölçüler, geometrik tolerans çerçeveleri, referanslar ve notlar sürüklenerek taşınır, gösterdikleri yere bağlı kalır. Küçük dairelere sığmayan ölçü okları dıştan gösterilir |
| 0.78 | 1 Ocak 2027 | PTC Creo parçaları ve montajları açılır (.prt.1, .asm.3 gibi adlarla da). Eski sürümlerin Parasolid (X_T) kalıpları, bozuk bir yüzey grubu yüzünden hiç açılmayan STEP dosyaları, SketchUp, Shapr3D, Alibre, IronCAD ve Creo View dosyaları eklendi; SolidWorks, CATIA ve NX okuyucusu yenilendi |
| 0.77 | 1 Ocak 2027 | Kalıp dolumu analizinde parçanın çıkarılabilecek kadar soğuduğu an ve yollukta kaybolan basınç; küçük kavisleri çok olan parçalarda analizin "ağ çok büyük" deyip durması düzeltildi; metal dökümde girişin çevresi donunca hesabın kopması giderildi |
| 0.76 | 1 Ocak 2027 | Enjeksiyon kalıbına gerçek kalıplarda bulunan elemanlar: konik kilit, itici plaka kılavuzu ve durdurma bileziği, taşıma kilidi, taşıma dişi, ayak ve açma cepleri; merkezleme pimleri 30 mm. Yan duvarları çok delikli parçalar okunur, uzun parçalar yan yana yerleşir |
| 0.75 | 1 Ocak 2027 | Enjeksiyon kalıbında SAN, PE-LD, sert PVC ve %30 cam elyaflı PA 6; parçanın eğimsiz yan yüzleri ve plastiğin aşındıracağı lokma çeliği uyarılır; montaj notlarına makine memesi ve pim delikleri eklendi |
| 0.74 | 1 Ocak 2027 | Devirmeli Döküm Kalıbı: alüminyum parça okunur; yatarken potasına metal dökülen, sonra yavaşça dikilirken geniş ağzından sakin dolan kalıp kurulur. Ağız, pota, adım adım devirme süresi, hız ve devirme momenti hesaplanır |
| 0.73 | 1 Ocak 2027 | Metal döküm analizi: kum kalıp, kokil ve basınçlı dökümde metalin kalıba akışı ve katılaşması; hız, soğuk birleşme, kapanan hava, sıcak nokta ve çekinti boşluğu; yolluk yüksekliğinden debi ve dolum süresi; 12 hazır alaşım |
| 0.72 | 1 Ocak 2027 | İşlem Planı parçanın tek bağlamada bitip bitmediğine bakar; bitmiyorsa ikinci bağlamayı kendisi ekler ve planlar. İki bağlama tek programda yazılır, arada uyarı ve duruş (M00) vardır: parça çevrilmeden devam edilmez. Bağlama kalıbı montajında tezgahın aynası ve ayakları da görünür |
| 0.71 | 1 Ocak 2027 | Hata günlüğü ve Sorun Bildir: program, yapılan işlemleri ve hataları bilgisayardaki bir günlüğe yazar, ani kapanmaların nedenini sonraki açılışta günlüğe ekler. Yardım > Sorun Bildir günlüğü gösterir, dosya olarak kaydeder; dosya ve parça adları ile çizimin içeriği günlüğe girmez, günlük kendiliğinden gönderilmez |
| 0.70 | 1 Ocak 2027 | Kalıp dolumu analizi: plastik enjeksiyonda eriyiğin adım adım ilerleyişi, dolum süresi, gereken basınç, kalıbı açan kuvvet, birleşme izleri, hava sıkışan ve eksik kalan yerler; yolluk girişi modelde tıklanarak seçilir |
| 0.69 | 1 Ocak 2027 | Makine projeleri imalata hazır: rulman, keçe, kama, cıvata, kaynak ve ölçüleriyle eksiksiz parçalar. Mengene döküm gövdeli gerçek bir tezgâh mengenesi; konik dişli ve sonsuz vida kapalı redüktör; vinçlerde kalın tambur mili, tork bağlantısı ve halat açısı denetimi. 300'den büyük UPN profillerinin eğimi düzeltildi |
| 0.68 | 1 Ocak 2027 | CAM planı hazır takımın yetmediği yerde gereken takımı parçadan hesaplar (çap, boyun, boy, tutucu) ve kitaplığınıza ekler; uzun ve riskli takımları işaretler, hiçbir takımın ulaşamadığı yerleri nedeni ve önerisiyle listeler |
| 0.67 | 1 Ocak 2027 | 3B modelde kesit türleri: tam, yarım, köşe, kademeli, döndürülmüş, kısmi ve profil kesiti; tıklanan deliklerden geçen kesit, parçaya göre değişen tarama, kesilmeden kalan gövdeler, dosyayla saklanan kesitler ve tek düğmeyle teknik resme aktarma |
| 0.66 | 1 Ocak 2027 | Teknik Resim'de kesit türleri: yarım, kademeli, döndürülmüş, kısmi, profil ve çeyrek kesit; taşınan kesit çizgisi kesiti yeniler. Hızlı Ölçü kesitlerde delikleri, eksen aralıklarını ve çapları doğru ölçülendirir. Program ölçülerden cıvata yuvası, segman ve O-ring kanalı, kama yuvası, rulman yeri ve dişi tanıyıp önerir, onaylananı yazar |
| 0.65 | 31 Aralık | Telefon ve tablet sürümü: Android paketi ve aynı yapıdan iOS projesi. 3B motoru, teknik resim, analiz ve CAM cihazın içinde, internetsiz çalışır. Parmakla çizme, seçme, döndürme ve yakınlaştırma; telefona sığan menü, panel ve pencereler. Çok mesnetli analizler daha az bellek kullanır |
| 0.64 | 31 Aralık | Metrik dışı dişler: G, Rp, Rc, R, NPT, UNC, UNF, UNEF, BSW, BSF, Tr ve Pg. Delik, Diş, Saplama ve Gelişmiş Delik'te ölçü listeden seçilir ya da yazılır (G 3/8, NPT 1/2); program yüzün çapına uyan dişleri önerir. Teknik Resim dişi ISO 6410'a göre ince çizgi ve notuyla çizer; CAM uygun matkabı, kılavuzu, diş frezesini ya da 55°, 60°, 30° diş ucunu seçer |
| 0.63 | 31 Aralık | Resimli ve videolu eğitim kitabı: 2B çizimden kalıba bütün modüller, adım adım örnekler, 34 kısa video ve bütün araçların listesi. Yardım > Kullanım Kılavuzu'ndan açılır, videolar GitHub'dadır |
| 0.62 | 30 Aralık | Tek bağlamada çıkmayan parçalar için ikinci (gerekirse üçüncü) bağlama önerisi: parçanın duruşu ve neyle tutulacağı seçilir, kalan işlemler kendiliğinden planlanır. Mengene, yumuşak çene, pabuç, ayna gibi bağlamalar simülasyonda görünür, takım çarparsa uyarır, sıkma kuvveti hesaplanır. Parçaya özel çene, plaka ya da ayna ayağı 3B montaj ve teknik resim olarak çıkar |
| 0.61 | 30 Aralık | Linux masaüstü programı: Ubuntu, Debian, Pardus ve Mint için kurulum paketi (.deb), diğer dağıtımlar için AppImage; menüde simgesi, dosyayı çift tıklayıp açma |
| 0.60 | 30 Aralık | SolidWorks teknik resmi (SLDDRW) açılır: görünüşler, ölçüler, notlar ve antet, dosyanın son kaydedildiği andaki görüntüsüyle. SolidWorks parçasındaki ölçü, tolerans ve referanslar modelin üzerinde görünür ve teknik resme gelir. Daha çok Parasolid (X_T) dosyası ve parçaları aynı adı taşıyan CATIA montajları açılır |
| 0.59 | 30 Aralık | Kesme kalıplarında parça banda yatay, dikey ya da açılı yerleştirilebilir, yararlanma yüzdeleri yan yana görünür. Bükmeli adımlı kalıpta çentik zımbaları şaşırtmalı; biri yan çakı görevi de görebilir |
| 0.58 | 29 Aralık | 3B modeldeki ölçü, tolerans, referans, yüzey ve kaynak işaretleri ile notlar teknik resme kendiliğinden gelir ve modelle yenilenir. Seçilen yere göre geometrik tolerans önerisi (3B'de ve modelden yapılmış paftada), yüzeye not, parça notu |
| 0.57 | 29 Aralık | Arayüz Türkçe, İngilizce ve Almanca: menüler, komut soruları, hesaplar, raporlar ve otomatik teknik resimler seçilen dilde. Dil başlangıç ekranından, Görünüm menüsünden ya da `DIL` komutuyla değişir; başlangıçta Türkçedir |
| 0.56 | 29 Aralık | Kokil ve alçak basınçlı döküm kalıbında yan delikli parça: maçayı, kalıp açılmadan önce yandaki hidrolik silindir çeker; silindir, ayakları ve kızağı hesaplanıp kurulur |
| 0.55 | 29 Aralık | Çekme kalıbında flanşsız kabın ağzı aynı vuruşta kesilebilir: zımbadaki omuz ile çekme halkası fazlayı kıstırarak keser |
| 0.54 | 29 Aralık | Alçak basınçlı döküm kalıbı: alüminyum parçanın yükseltme, doldurma ve sıkıştırma basınçları, alttan giren yolluğu, katılaşması ve çevrimi hesaplanır; fırının üstünde çalışan kalıp hava kanallarıyla kurulur |
| 0.53 | 29 Aralık | Plastik enjeksiyon kalıbında eğik itici: içe bakan tırnaklar modelde bulunur, parçayı iterken yana çekilen eğik iticiler ve bronz kılavuzları hesaplanıp kurulur |
| 0.52 | 29 Aralık | Enjeksiyon ve basınçlı döküm kalıbında yan maçayı hidrolik silindirle çekme: silindir, taşıyıcısı ve cıvataları hesaplanıp kurulur; eğik pimin yetmediği uzun ve geniş maçalarda kendiliğinden seçilir |
| 0.51 | 29 Aralık | Sac Metal altında hassas kesme kalıbı: kenarı bütün kalınlıkta düz çıkan parçalar için ringzackeli baskı plakası, karşı zımba ve çok küçük boşlukla kesen kalıp |
| 0.50 | 29 Aralık | Sac Metal altında flanş kesme kalıbı: çekilmiş parçanın flanşındaki düzensiz kenarı ölçüsüne kesen kalıp; yuvarlak, köşeli ve serbest biçimli flanşlar modelden okunur |
| 0.49 | 29 Aralık | Zar delme kalıbı: dövmede deliklerin içinde kalan zarı bütün deliklerde tek vuruşta çıkaran kalıp. Çapak kesme zımbası yuvarlak parçalarda eğimli duvara değil düz yüzeye basar |
| 0.48 | 29 Aralık | Kokil (yerçekimi) döküm kalıbı: alüminyum parçanın nasıl duracağı, yolluğu, yavaş dolan ağzı, besleyicileri, katılaşma süresi ve ısı dengesi hesaplanır; iki yarım, iticiler, kılavuzlar ve plakalar kurulur |
| 0.47 | 29 Aralık | Basınçlı döküm kalıbında yan maçalar: yan delikli alüminyum, magnezyum ve çinko parçalar için kızak, eğik pim ve kilit takozu hesaplanır ve kurulur; metal bu parçalarda maçaların yoluna çıkmayan yandan gelir |
| 0.46 | 29 Aralık | Mac masaüstü programı: Apple Silicon için disk görüntüsü, Finder'dan dosya açma, ⌘ kısayolları ve silme tuşu, izleme dörtgeniyle yakınlaştırma ve kaydırma |
| 0.45 | 29 Aralık | Boru, kutu ve içi boş alüminyum profiller için köprülü ekstrüzyon kalıbı: portlar, köprüler, kaynak odası, maça ve yatak boyları hesaplanır, iki parçalı kalıp kurulur |
| 0.44 | 29 Aralık | Dövme parçalar için çapak kesme kalıbı: sıcak ya da soğuk kesme, kesme kuvveti, boşluk ve pres hesaplanır; parçanın biçimindeki zımba, kesme plakası, sıyırıcı ve sütunlu set kurulur |
| 0.43 | 29 Aralık | Toz metal parçalar için presleme kalıbı: tek basamaklı ya da göbekli flanşlı parça okunur; basınç, dolum, pres, sıkı geçme bilezik hesaplanır; ayrı alt zımbalar, maça milleri ve sütunlu set kurulur |
| 0.42 | 29 Aralık | Alüminyum profiller için ekstrüzyon kalıbı: dolu ve açık profilin kesiti okunur; pres, açıklık sayısı, oran, basınç, kuvvet ve bölge bölge yatak boyları hesaplanır; kalıp, destek, yastık, bilezik ve teknik resimler kurulur |
| 0.41 | 29 Aralık | Vakumla şekillendirme kalıbı: ince duvarlı kaptan dişi ya da erkek kalıp, vakum delikleri, vakum kutusu, soğutma, levha çerçevesi ve itici takoz; parça okuma hızlandı |
| 0.40 | 29 Aralık | Sıcak dövme için kapalı kalıp: çapak köprüsü ve odası, dövme kuvveti, pres ve takoz hesabı; iki lokma, sütunlu pabuçlar ve itici |
| 0.39 | 29 Aralık | Çinko (Zamak) parçalar için sıcak kamaralı basınçlı döküm kalıbı: yolluk burcu, suyla soğuyan yolluk konisi; malzeme listesinde Zamak ve magnezyum |
| 0.38 | 29 Aralık | Alüminyum ve magnezyum için basınçlı döküm kalıbı: dolum süresi, yolluk ağzı, dağıtıcı, taşma cepleri, piston ve makine hesaplanır; gözler, dağıtıcı ve taşma cepleri sıcak iş çeliği lokmalarda, döküm kovanı ve iticilerle kurulur |
| 0.37 | 29 Aralık | Şişe ve bidonlar için şişirme kalıbı: içi boş parça modelden okunur, hortum, şişirme oranı, kapama kuvveti ve soğutma hesaplanır; dip, gövde ve boyun blokları, kesme kenarı ve çapak yuvası, çakı plakaları ve üfleme pimiyle kurulur |
| 0.36 | 29 Aralık | Isıyla sertleşen plastikler için sıkıştırma ve transfer kalıbı: toz boşluğu ya da pota, pişme süresi, pres kuvveti ve ısıtma gücü hesaplanır; yükleme plakası, pota, zımba, fişek rezistanslar ve yalıtım levhalarıyla kurulur |
| 0.35 | 29 Aralık | Sıcak yolluklu plastik enjeksiyon kalıbı: 2 ya da 4 gözde her parçaya ısıtmalı meme girer, yolluk artığı kalmaz; dağıtıcı, memeler, ısıtma gücü, ısıl uzama ve soğuk boşluklar hesaplanıp kurulur |
| 0.34 | 29 Aralık | Üç plakalı plastik enjeksiyon kalıbı: yolluk 2 ya da 4 gözde parçalara üstten nokta olarak girer ve kendiliğinden kopar; sıyırma plakası, taşıyıcı sütunlar, mesafe cıvataları ve plakaların açılma yolları hesaplanıp kurulur |
| 0.33 | 29 Aralık | Makine elemanları: konik ve sonsuz vidalı dişlilerde gerçek diş, tamburda helis halat kanalı, DIN 15401 ölçülerinde kanca; vinçlerde baş kirişi, yürütme, döndürme ve kaldırma tahrikleri hesabıyla birlikte |
| 0.32 | 29 Aralık | Plastik enjeksiyon kalıbında sıyırıcı plaka: itici pim izi istenmeyen ya da pime yer olmayan ince parçalar erkekten bütün kenarından itilir; sıyırıcı lokma, itme çubukları ve hareketli tarafta duran sütunlar hesaplanıp kurulur |
| 0.31 | 29 Aralık | Simülasyonda kiriş elemanı (profil çerçeveleri), ön yüklü cıvata bağlantısı ve kauçuk gibi çok uzayan malzemeler; hazır malzemelerde değerin kaynağı; NAFEMS örnekleriyle karşılaştırma |
| 0.30 | 29 Aralık | Plastik enjeksiyon kalıbında yan maçalar: yan delikler modelden okunur, burun, kızak, eğik pim, kilit takozu ve kılavuz çıtalar hesaplanıp kalıba yerleştirilir. Yuvarlak duvardaki yan delikler de tanınır |
| 0.29 | 29 Aralık | CAM: trokoidal boşaltma, ikinci iş miline parça aktarma, prob ile sıfır alma ve ölçü denetleme; simülasyon bütün işlemlerde talaşı gösterir ve kalem gövdesinin çarpmasını denetler; tornada boylar tolerans ortasına işlenir |
| 0.28 | 29 Aralık | Kalıp Araçları > Plastik: Enjeksiyon Kalıbı. Parçanın açılma yönü, et kalınlığı ve itici yerleri modelden okunur; kapama kuvveti, soğuma, yolluk ve itme hesaplanır, 1, 2 ya da 4 gözlü iki plakalı kalıp teknik resimleriyle kurulur. Büyük montajların yan görünüşü çok daha hızlı çizilir |
| 0.27 | 28 Aralık | Kalıp Araçları > Sac Metal: Bükmeli Adımlı Kalıp. Delme, çentik, bükme ve ayırma tek kalıpta; istasyon düzeni, kuvvetler, 3B kalıp ve teknik resimler |
| 0.26 | 28 Aralık | Sac Metal altında çekme kalıbı: silindirik kabı modelden okuyan, açınımını, çekme sayısını ve kuvvetleri hesaplayan, her çekme için pot çemberli ters kalıbı 3B montajı ve teknik resimleriyle kuran bölüm |
| 0.25 | 28 Aralık | Sac Metal altında yuvarlama kalıbı: menteşe gözü gibi kenarları saran kalıp, uç bükme operasyonu L kalıbında; çizgi üzerinden bükümde açı 340°'ye kadar |
| 0.24 | 28 Aralık | Sac Metal altında kenar kıvırma kalıbı: üst üste katlanan kenarı önce yatıran, sonra ezen iki istasyonlu kalıp; 90° ön büküm için L kalıbı aynı parçadan okunur |
| 0.23 | 28 Aralık | Sac Metal altında kombine kesme kalıbı: delikleri ve çevreyi tek vuruşta kesen, alt çakılı, yaylı sıyırıcılı ve iticili kalıp; tek 90° büküm için karşı dayamalı L bükme kalıbı, 3B montajları ve teknik resimleriyle |
| 0.22 | 28 Aralık | Sac Metal altında bükme kalıbı: bükümleri modelden okuyan, geri yaylanmayı hesaba katan V ve karşı baskılı U kalıpları, 3B montajı ve teknik resimleriyle |
| 0.21 | 28 Aralık | Kalıp Araçları altında Sac Metal: modeldeki parçayı okuyup banda yerleştiren, hesabını yapan ve bütün elemanlarıyla 3B kesme ve delme kalıbını, teknik resimlerini kuran bölüm |
| 0.20 | 26 Aralık | Parça Bilgileri: açılan CATIA, NX, SolidWorks ve STEP dosyalarına gömülü parça özellikleri, standart ve parça notları, ölçü ve toleranslar; STEP dosyasında model üzerine çizilmiş not ve semboller |
| 0.19 | 26 Aralık | Projelerim: mengene, vinçler, tahrikler ve kaplinler için hesaptan 3B montaj, 2B çizim ve toleranslı teknik resim; 48 yeni makine elemanı hesabı |
| 0.18 | 26 Aralık | Sac levha: çevresel ve süpürülmüş flanş, sekme, kaynaklı köşe, köşe kırma, büküm çentiği, bayrak, sekme ve yuva, menfez, normal kesme, katları aç ve katla, ayrım hattı, büküm ekle, çapraz kırma, büküm tablosu |
| 0.17 | 26 Aralık | CAM'de ölçüyle takım ekleme ve takım tasarımı, 3/4/5 eksen, döner takımlı ve çok işlevli tezgahlar; C++ denemesinin silinmesi, gizlilik ve güvenlik düzenlemeleri |
| 0.16 | 26 Aralık | Ayrı çalışma alanları: 2B Çizim, 3B ve Yüzey, Teknik Resim, Analiz, Üretim |
| 0.15 | 24 Aralık | Büyük montajlarda hız, pah ölçüsü, çakışmayan hızlı ölçülendirme |
| 0.14 | 24 Aralık | Referans düzlemleri ve açılı taslak, düzenlenebilen antet ve firma logosu |
| 0.13 | 24 Aralık | Açılış ekranı, yerinde ve güvenli kayıt, CADRUN adı ve logosu |
| 0.12 | 24 Aralık | Makine elemanları hesapları ve 3B modelleri |
| 0.11 | 23 Aralık | Genişletilmiş Unsurlar, açılır listeli menüler |
| 0.10 | 23 Aralık | 3B modelden antetli teknik resim |
| 0.9 | 23 Aralık | Dayanım, titreşim, ısı ve burkulma analizi |
| 0.8 | 23 Aralık | CAM: takım yolları, simülasyon, G-kodu |
| 0.7 | 23 Aralık | Yüzey, sac levha, kalıp, yapı ve profil sekmeleri |
| 0.6 | 23 Aralık | SolidWorks, CATIA ve NX dosyalarını açma |
| 0.5 | 23 Aralık | Montaj: ilişkiler, çakışma denetimi, patlatılmış görünüş |
| 0.4 | 23 Aralık | Parametrik 3B: taslak, kısıt, geçmişi düzenlenebilen parça |
| 0.3 | 22 Aralık | Windows masaüstü programı |
| 0.2 | 22 Aralık | 2B'nin tamamlanması: DWG, kısıtlar, dinamik bloklar, pafta seti |
| 0.1 | 22 Aralık | ISO kurallarına göre 2B teknik resim |
| 0.0 | 4 Aralık | İlk sürüm: tarayıcıda temel 2B çizim, basit katılar, STEP |

Yeni bir büyük geliştirmede `frontend/package.json` içindeki ikinci hane bir artırılır ve bu tabloya satır eklenir.
