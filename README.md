# OpenCAD Pro

Tarayıcıda çalışan, açık kaynaklı 2B çizim ve 3B katı modelleme programı. Aynı program masaüstünde de çalışır. CAM bölümü freze ve torna için takım yolu, simülasyon ve G-kodu üretir (Fanuc, Siemens, Mazak EIA/ISO, Heidenhain ve diğerleri). Hedef, analiz (CAE) bölümünü de eklemek.

## Kurulum

Gerekenler: Python 3.13, Node.js 22, Yarn 1.

```bash
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt      # Windows: .venv\Scripts\pip
cd frontend && yarn install && yarn build && cd ..
cd backend && ../.venv/bin/uvicorn server:app --port 8001
```

Ardından http://localhost:8001 adresini açın.

Arayüzü geliştirirken sunucuyu açık bırakıp `frontend` klasöründe `yarn start` çalıştırın (http://localhost:3000).

## Masaüstü programı

Aynı arayüz ve 3B motoru tek bir pencerede, internetsiz çalışır (`desktop/main.py`). Windows kurulum dosyasını GitHub Actions'taki `windows` işi üretir ve kurup dener. Windows 10/11 ve WebView2 gerekir; WebView2, Windows 11 ile birlikte gelir.

Kendiniz derlemek için, `frontend` klasöründe `yarn build` çalıştırdıktan sonra:

```bash
pip install -r desktop/requirements.txt
pyinstaller desktop/opencad.spec      # sonuç: dist/OpenCAD Pro
```

## İsteğe bağlı bulut kaydı

Program bu ayarlar olmadan da çalışır; çizimler tarayıcıda saklanır ve `.ocad` olarak indirilir. Google ile giriş ve bulut projeleri için `backend/.env` dosyasına şunlar yazılır:

```
MONGO_URL=...
DB_NAME=opencad
CLERK_PUBLISHABLE_KEY=...
CLERK_SECRET_KEY=...
```

## Testler

```bash
cd frontend && yarn lint && CI=true yarn test
cd backend && ../.venv/bin/python -m pytest     # sunucu 8001 portunda açıkken
```

## Klasörler

- `frontend/src/cad`: çizim çekirdeği, komutlar, dosya okuma ve yazma
- `backend`: OpenCASCADE ile katı model, STEP/IGES/DXF okuma, 3B modelden 2B görünüş ve kesit çıkarma
- `backend/cam`: takım yolları (freze, torna) ve kumandaların G-kodu çıktısı
- `dwg`: DWG dosyalarını DXF'e ve geri çeviren Rust kodu, derlenmişi `frontend/public/dwg` içinde
- `desktop`: masaüstü penceresi, kurulum dosyası ve paket denemesi
- `backend/native`: dondurulmuş, ayrı C++/Qt denemesi

## Lisans

GNU General Public License sürüm 3 veya sonrası (`GPL-3.0-or-later`). Ayrıntı: [LICENSE](LICENSE).

Programla birlikte gelen başkalarına ait parçalar kendi lisanslarıyla dağıtılır:

| Parça | Ne için | Lisans |
| --- | --- | --- |
| [acadrust](https://crates.io/crates/acadrust) | DWG okuma ve yazma | MPL-2.0 |
| [ACadSharp](https://github.com/DomCR/ACadSharp) | acadrust'ın dayandığı DWG kodu | MIT |
| [ezdxf](https://github.com/mozman/ezdxf) | DXF okuma ve yazma, tarama desenleri | MIT |
| [Shapely](https://github.com/shapely/shapely) (GEOS ile) | CAM: düzlemde ofset ve birleştirme | BSD-3-Clause (GEOS: LGPL-2.1) |
| [Liberation](https://github.com/liberationfonts/liberation-fonts) yazı tipleri | metin stilleri | SIL OFL 1.1 |
