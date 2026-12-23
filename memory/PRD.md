# KadranCAD — PRD

## Original problem
User shared https://mech-elements-lab.preview.emergentagent.com and asked to rebuild "KadranCAD": a browser CAD studio with AutoCAD menu layout, 2D drafting + 3D solid modeling, many import formats, STEP (.stp) as main output (plus DXF/STL), optional Google login for cloud projects, and a minimal native (C++/Qt/OpenCASCADE) desktop version delivered as source on /native.

## Architecture
- Frontend: React + Canvas2D (custom 2D kernel `src/cad/geom.js`, `modify.js`), three.js 3D viewport, generator-based command engine (`engine.js`, `commands2d.js`, `commands3d.js`, `commandsApp.js`), store with undo/redo + localStorage autosave.
- Backend: FastAPI + CadQuery/OCP (OpenCASCADE) `cad_engine.py`: feature list → B-rep → tessellation; STEP/STL/IGES/BREP export; STEP/IGES/BREP import; ezdxf DXF import; Mongo `projects` (per-user, Clerk auth).
- Auth: Emergent-managed Clerk, Google only, optional.
- Native: `/app/backend/native` (CMake+vcpkg, Qt6, OCC, GoogleTest), served by `/api/native/files` + `/api/native/zip`.

## Implemented (2026-12-04)
- AutoCAD menus + ribbon (Giriş/Ekle/Açıklama/3B), tool palette, properties, model tree, layers, command line with aliases, coordinate entry (abs, @rel, polar), OSNAP/GRID/ORTHO/POLAR/SNAP, F-keys
- 2D: line, pline, circle(3P/2P/TTR), arc, rect, polygon, ellipse, spline, point, hatch, text/mtext, xline; move/copy/rotate/scale/mirror/erase/offset/trim/extend/fillet/chamfer/array/explode/join/break/stretch; dims linear/aligned/radius/diameter/angular/leader; dist/area/id/list
- 3D: box/cyl/sphere/cone/torus/wedge, extrude (taper), revolve, union/subtract/intersect, edge fillet/chamfer, hole, shell, pattern, move/rotate/mirror 3D, massprop; parametric editing in model tree; ViewCube, visual styles
- Export STEP (assembly B-rep), STL, IGES, DXF; Import STEP/IGES/BREP/STL/OBJ/3MF/GLTF/PLY/DXF/SVG/.kadran
- Cloud projects (Projelerim) for signed-in users; .kadran download otherwise
- /native source viewer + ZIP

## Backlog
- P1: Sweep, Loft, Draft, section plane, 3D distance measure, edge picking for fillet, 3D gizmo
- P1: Turkish labels for 2D tool buttons (currently English AutoCAD names), larger ViewCube labels
- P2: assemblies, drawing views from 3D, mechanical elements lab link, native expansion
- Minor: validate feature payload (missing id → 500), upload size limit
