# OpenCAD Pro

Tarayıcıda çalışan, açık kaynaklı 2B çizim ve 3B katı modelleme programı. Hedef, aynı programı masaüstünde de çalıştırmak ve analiz (CAE) ile CAM bölümlerini eklemek. Analiz ve CAM henüz yoktur.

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
- `dwg`: DWG dosyalarını DXF'e ve geri çeviren Rust kodu, derlenmişi `frontend/public/dwg` içinde
- `backend/native`: dondurulmuş, ayrı C++/Qt denemesi

## Lisans

GNU General Public License sürüm 3 veya sonrası (`GPL-3.0-or-later`). Ayrıntı: [LICENSE](LICENSE).

Programla birlikte gelen başkalarına ait parçalar kendi lisanslarıyla dağıtılır:

| Parça | Ne için | Lisans |
| --- | --- | --- |
| [acadrust](https://crates.io/crates/acadrust) | DWG okuma ve yazma | MPL-2.0 |
| [ACadSharp](https://github.com/DomCR/ACadSharp) | acadrust'ın dayandığı DWG kodu | MIT |
| [ezdxf](https://github.com/mozman/ezdxf) | DXF okuma ve yazma, tarama desenleri | MIT |
| [Liberation](https://github.com/liberationfonts/liberation-fonts) yazı tipleri | metin stilleri | SIL OFL 1.1 |
