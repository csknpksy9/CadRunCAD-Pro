# OpenCAD Pro — Native (Masaüstü) Minimum Sürüm

C++20 + Qt 6 + OpenCASCADE ile yazılmış, web sürümüyle aynı özellik modelini kullanan sade masaüstü uygulaması.

## Kapsam
- AutoCAD tarzı menü çubuğu (Dosya, Çiz, Katı, Değiştir, Yardım), 3B görünüm alanı, komut satırı
- 2B: LINE, CIRCLE, RECTANGLE (XY düzleminde, komut satırından koordinatla)
- 3B: EXTRUDE, REVOLVE, BOX, CYLINDER, UNION, SUBTRACT
- Dosya: STEP içe/dışa aktarma, STL dışa aktarma

## Derleme (Windows / Linux / macOS)
```bash
git clone https://github.com/microsoft/vcpkg && ./vcpkg/bootstrap-vcpkg.sh
cmake -B build -S . -DCMAKE_TOOLCHAIN_FILE=./vcpkg/scripts/buildsystems/vcpkg.cmake -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release -j
ctest --test-dir build --output-on-failure
./build/opencad
```
İlk derlemede vcpkg Qt 6 ve OpenCASCADE'i kaynaktan derler (30–60 dk sürebilir).

## Komut örnekleri
```
REC 0,0 100,60
EXTRUDE 25
BOX 120,0,0 40 40 40
SUBTRACT 1 2
EXPORT parca.step
```
- `LINE x1,y1 x2,y2`, `CIRCLE cx,cy r`, `REC x1,y1 x2,y2`
- `EXTRUDE h` — son kapalı profili Z yönünde uzatır
- `REVOLVE x1,y1 x2,y2 açı` — son profili verilen eksen etrafında döndürür
- `BOX x,y,z l w h`, `CYL x,y,z r h`
- `UNION a b`, `SUBTRACT a b` — gövde numaraları
- `IMPORT dosya.step`, `EXPORT dosya.step`, `STLOUT dosya.stl`, `UNDO`

## Klasör yapısı
- `src/core` — belge modeli, geometri ve komut ayrıştırıcı (Qt'den bağımsız, test edilebilir)
- `src/io` — STEP/STL okuma-yazma
- `src/ui` — Qt pencere, OpenCASCADE görüntüleyici, komut satırı
- `tests` — GoogleTest birim testleri
