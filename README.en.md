<div align="center">

<picture><source media="(prefers-color-scheme: dark)" srcset="desktop/logo/cadrun-koyu-zemin.svg"><img src="desktop/logo/cadrun-acik-zemin.svg" alt="CADRUN" height="84"></picture>

**From drawing to machine in one program: open source CAD, CAE and CAM**

[![test](https://github.com/csknpksy9/CadRun-Pro/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/csknpksy9/CadRun-Pro/actions/workflows/test.yml)
[![windows](https://github.com/csknpksy9/CadRun-Pro/actions/workflows/windows.yml/badge.svg?branch=main)](https://github.com/csknpksy9/CadRun-Pro/actions/workflows/windows.yml)
[![Release](https://img.shields.io/github/v/release/csknpksy9/CadRun-Pro?label=release&color=00b8d4)](https://github.com/csknpksy9/CadRun-Pro/releases/latest)
[![GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-blue)](LICENSE)

**[Download for Windows, Mac, Linux and Android](https://github.com/csknpksy9/CadRun-Pro/releases/latest)** · [User manual](frontend/public/manual/cadrun-en.pdf) · [44 short videos (Turkish)](https://github.com/csknpksy9/CadRun-Pro/tree/videolar) · [Türkçe](README.md)

<img src="docs/resimler/freze-simulasyonu.gif" alt="Milling simulation of a flange in CADRUN: the stock is machined step by step" width="880">

</div>

With CADRUN you draw a part, model it in 3D, check its strength, make the technical drawing, build its mould and write the CNC program, all in one window and on one file. It is free, works offline, needs no account and does not send your drawings anywhere.

> The interface comes in English, German and Turkish. It starts in Turkish: choose **English** at the top of the start screen, or type `LANGUAGE`. The pictures here and in the [English manual](frontend/public/manual/cadrun-en.pdf) still show the Turkish labels; the manual gives each with its translation.

## What it does

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/resimler/2b-cizim.png" alt="2D drawing of a dimensioned plate">
<h3>2D drafting</h3>
Commands, layers, blocks and a command line that AutoCAD and ZWCAD users will recognise. Opens and saves DWG and DXF. Change the value of a dimension and the geometry follows.
</td>
<td width="50%" valign="top">
<img src="docs/resimler/3b-parca.png" alt="3D model of a flange with its model tree">
<h3>3D design and assemblies</h3>
Sketch-based parts with an editable history. Surface, sheet metal and profile tools; assemblies with mates and interference checks. Metric, G, NPT, UNC/UNF, trapezoidal and many other threads are ready in their standard sizes.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/resimler/teknik-resim.png" alt="Assembly drawing of a vise with title block and parts list">
<h3>Technical drawings</h3>
Views from the model and every kind of section: full, half, offset, aligned, broken-out. ISO tolerances, surface symbols, a title block with your company logo and a parts list. Tolerances written on the model come to the sheet. Output as PDF, DWG and DXF.
</td>
<td width="50%" valign="top">
<img src="docs/resimler/torna.png" alt="Turning simulation of a stepped shaft">
<h3>Manufacturing (CAM)</h3>
Automatic operation plan, simulation and G-code for milling, turning and multitasking machines: Fanuc, Siemens, Heidenhain, Mazak EIA/ISO, LinuxCNC, GRBL. It also plans turning the part over and clamping it again, and works out how far the part bends under the cutting force. Reads and writes Mazatrol files (.PBQ).
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/resimler/analiz.png" alt="Stress distribution in a bracket">
<h3>Strength analysis (CAE)</h3>
Finite element strength, natural frequency, vibration, buckling, fatigue, heat, drop and impact. Contact, friction, preloaded bolts, beams, rubber and permanent deformation are taken into account.
</td>
<td width="50%" valign="top">
<img src="docs/resimler/akis.png" alt="Streamlines and speed in the channels of a water block">
<h3>Flow through a part</h3>
Water, oil or air passing through a block, a valve or a cooling channel: pressure loss, the flow at each opening and the streamlines. The program finds the hollow inside by itself.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/resimler/kalip-dolumu.gif" alt="A plastic box lid filling in the mould">
<h3>Plastic mould filling</h3>
Shows how the melt fills the mould, the pressure needed, weld lines and trapped air; works out cooling time, shrinkage and warpage.
</td>
<td width="50%" valign="top">
<img src="docs/resimler/dokum.png" alt="Freezing times and the hot spot of a cast cover">
<h3>Metal casting</h3>
Filling and freezing of the metal in sand, permanent mould and die casting: cold areas, hot spots and where shrinkage cavities are to be expected.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/resimler/sac-metal-kalip.png" alt="Progressive die built from the calculation">
<h3>Sheet metal dies</h3>
Reads the sheet part from the model, does the calculation and builds the die with all its elements: cutting, fine blanking, compound, bending, hemming, curling, drawing and progressive dies.
</td>
<td width="50%" valign="top">
<img src="docs/resimler/enjeksiyon-kalibi.png" alt="Exploded view of a two-cavity injection mould">
<h3>Plastic, casting and forging moulds</h3>
Built the same way: injection moulds (side cores, three-plate, hot runner, up to 16 cavities), compression, blow and vacuum moulds; high and low pressure, gravity and tilt casting; forging, extrusion and powder metal dies.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/resimler/makine-projeleri.png" alt="Ready machine projects: vise, cranes, drives">
<h3>Machine elements</h3>
66 calculations for shafts, bearings, gears, bolts, springs, belts and more, and 19 ready projects from a vise to a bridge crane. One button turns a calculation into a 3D model and drawings.
</td>
<td width="50%" valign="top">
<img src="docs/resimler/maliyet.png" alt="Cost and carbon per part">
<h3>Cost</h3>
Works out the cost and carbon footprint per part from the material and the times in the operation plan, and shows how it falls with quantity.
</td>
</tr>
</table>

<img src="docs/resimler/arayuz.png" alt="The CADRUN window: work areas on top, the milling tool paths of a flange in the middle, the operation plan on the right">

## Download

### Windows

1. Get `CADRUN-Kurulum-….exe` from the [latest release](https://github.com/csknpksy9/CadRun-Pro/releases/latest) (about 300 MB).
2. Run it. No administrator rights are needed; the installer has an English option.
3. The installer is not signed yet, so Windows may show a warning. Choose "More info", then "Run anyway".

Windows 10 or 11 (64-bit) is required.

### Mac

1. Get `CADRUN-Kurulum-…-Mac.dmg` from the [latest release](https://github.com/csknpksy9/CadRun-Pro/releases/latest), open it and drag CADRUN onto the Applications folder beside it.
2. Open CADRUN. It does not carry Apple's paid developer signature, so macOS refuses the first time. Close the message with "Done" (do not move the program to the Bin).
3. At the bottom of System Settings > Privacy & Security, press "Open Anyway" beside CADRUN and confirm with your password. This is needed only once.

A Mac with Apple silicon (M1 or later) and macOS 14 or later is required. There is no package for Intel Macs. Shortcuts use ⌘ in place of Ctrl. On a trackpad, scrolling or pinching zooms; in 2D, Shift with two fingers moves the view.

### Linux

The [latest release](https://github.com/csknpksy9/CadRun-Pro/releases/latest) has two packages (64-bit, x86).

**Ubuntu 22.04, Debian 12, Pardus 23, Linux Mint 21 and later:** get `CADRUN-Kurulum-…-Linux.deb` and double-click it, or run this in the folder it is in:

```bash
sudo apt install ./CADRUN-Kurulum-*-Linux.deb
```

The program is in the menu as CADRUN. A newer version installs over it the same way; `sudo apt remove cadrun` removes it.

**Fedora, openSUSE, Arch and others:** `CADRUN-Kurulum-…-Linux.AppImage` runs without being installed. The first line allows it to run, the second adds it to the menu (`--uninstall` takes it out):

```bash
chmod +x CADRUN-Kurulum-*-Linux.AppImage
./CADRUN-Kurulum-*-Linux.AppImage --install
```

### Android

1. On your phone or tablet, get `CADRUN-…-Android.apk` from the [newest release](https://github.com/csknpksy9/CadRun-Pro/releases/latest) and open it.
2. Android asks once for a file from outside its store: allow your browser through "Settings", go back and tap "Install".

It needs Android 8 or later, an up to date "Android System WebView" and at least 4 GB of memory. The 3D engine runs inside the device; the program has no permission to reach the internet. Details (in Turkish): [phones and tablets](docs/OZELLIKLER.md#telefon-ve-tablet).

The iPhone and iPad version is built from the same code but has no ready package yet: Apple asks for a paid developer membership to give one out. With a Mac you can [build it yourself](mobile/README.md).

## File types

| | Opens | Saves |
| --- | --- | --- |
| **2D** | DWG, DXF, PDF, SVG, PLT and pictures | DWG, DXF, PDF, SVG, PLT, PNG |
| **3D** | STEP, IGES, BREP, FreeCAD | STEP, IGES, BREP |
| **Other CAD programs** | SolidWorks (parts, assemblies, drawings), CATIA V5, NX, PTC Creo, Inventor, Fusion, Rhino, SketchUp, Parasolid (X_T, X_B) | |
| **No sample at hand** | Solid Edge, ACIS, Shapr3D and a few more: a reader is there, still untested | |
| **Meshes** | STL, 3MF, OBJ, PLY, GLB and others | STL, 3MF, OBJ, PLY, GLB, USD |

Parts from other programs come in as exact solids without their feature history, and not every file opens. A SolidWorks drawing opens as it looked when last saved.

## Good to know

CADRUN is young and moving fast, which is why its version starts with 0.

- The G-code has not been run on a real machine yet. Make the first run in the air, without a part.
- Analysis results are checked automatically against examples that can be worked out by hand; three published NAFEMS benchmarks are met within 1.5%. A side by side comparison with a commercial program is still to be done.
- Flow, mould filling, warpage and metal casting are checked against known formulas and published examples, not yet against measurements from a real mould. Use them to compare designs, and confirm the decision with a trial run.
- Machine element and die calculations are preliminary designs. A qualified engineer should check them before anything is made.

## Privacy

There is no measuring, advertising or tracking code in the program; your drawings stay on your computer. On Windows the window is drawn by Microsoft's WebView2. By itself that component asks Microsoft for settings and updates and sends a dump if it crashes; CADRUN turns this off ([`desktop/quiet.py`](desktop/quiet.py)), and every installer is tried to make sure the component sends no request out. The component that draws the window on Linux (Qt WebEngine) is tried the same way. The updater of WebView2 and the diagnostic data of Windows belong to Windows; CADRUN does not change them. The Linux and Mac packages were measured at system level too: on Linux the program reaches nothing outside; on a Mac its window does not call the macOS service with the lists of dangerous web sites (Safe Browsing), which macOS may still download by itself.

The program writes what was done and what went wrong to a log on your computer. It is never sent anywhere by itself, and holds no names of files or parts, no folders and nothing of your drawing. **Help > Report a Problem** shows it; you save it as a file and share it if you wish.

## Run from source

You need Python 3.13, Node.js (22.22.2 or later in the 22 series, or 24.15.0 and later; `yarn install` stops on older ones) and Yarn 1.

```bash
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt      # Windows: .venv\Scripts\pip
cd frontend && yarn install && yarn build && cd ..
cd backend && ../.venv/bin/uvicorn server:app --port 8001
```

Then open http://localhost:8001. On Linux the analysis mesher also needs `libglu1-mesa libxft2 libxcursor1 libxinerama1`. To open SolidWorks, CATIA and NX files, run `sh backend/cadmpeg.sh` once with Rust 1.89 or later (15 to 30 minutes).

## Contributing

Bug reports, ideas and code are welcome, in English or Turkish: see the [contributing guide](CONTRIBUTING.md). The most useful thing you can do is try the program with your own part and [tell us what happened](https://github.com/csknpksy9/CadRun-Pro/issues/new/choose).

## License

GNU General Public License, version 3 or later (`GPL-3.0-or-later`), see [LICENSE](LICENSE). The third-party components and their licenses are listed in the [Turkish README](README.md#lisans).
