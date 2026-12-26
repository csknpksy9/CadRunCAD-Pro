# Sürüm geçmişi

Numara üç haneden oluşur, örneğin 0.17.4:

- **Birinci hane** program tamamlanmış sayıldığında 1 olur. O zamana kadar 0'dır.
- **İkinci hane** ana programa giren büyük geliştirmeleri sayar. İlk sürüm 0.0 kabul edildi.
- **Üçüncü hane** aradaki düzeltme ve küçük eklemelerdir, kurulum hazırlanırken kendiliğinden artar.

26 Aralık 2026'ya kadar numara elle yazılıydı ve bütün kurulumlarda 0.2.0 görünüyordu. Aşağıdaki numaralar geçmişe bakılarak sonradan verildi.

| Sürüm | Tarih (2026) | Getirdiği |
| --- | --- | --- |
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
