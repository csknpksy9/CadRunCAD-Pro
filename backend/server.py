import io
import logging
import math
import os
import tempfile
import uuid
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, List, Optional

import ezdxf
from ezdxf.lldxf.encoding import decode_dxf_unicode
from dotenv import load_dotenv
from fastapi import APIRouter, Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool
from starlette.middleware.cors import CORSMiddleware

import cad_engine
import drawing

try:  # launched as `backend.server` (the default)
    from backend.clerk_auth import clerk_router, require_user
except ModuleNotFoundError:  # launched from inside backend/ as `server`
    from clerk_auth import clerk_router, require_user

ROOT_DIR = Path(__file__).parent
NATIVE_DIR = ROOT_DIR / "native"
load_dotenv(ROOT_DIR / ".env")

# Cloud projects are optional: without MONGO_URL everything except /projects works.
client = AsyncIOMotorClient(os.environ["MONGO_URL"]) if os.environ.get("MONGO_URL") else None
db = client[os.environ.get("DB_NAME", "opencad")] if client else None

app = FastAPI()
api_router = APIRouter(prefix="/api")


class FeaturesIn(BaseModel):
    features: List[dict]
    name: Optional[str] = "model"


class ProjectIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    doc: dict


class Project(BaseModel):
    id: str
    name: str
    updated_at: str
    created_at: str
    doc: Optional[dict] = None


@api_router.get("/")
async def root():
    return {"message": "OpenCAD Pro API"}


@api_router.post("/cad/build")
async def cad_build(body: FeaturesIn):
    return await run_in_threadpool(cad_engine.build, body.features)


class DrawingIn(FeaturesIn):
    views: List[dict]


@api_router.post("/cad/drawing")
async def cad_drawing(body: DrawingIn):
    try:
        return await run_in_threadpool(drawing.drawing, body.features, body.views)
    except (ValueError, KeyError) as e:
        raise HTTPException(400, str(e))


@api_router.post("/cad/export/{fmt}")
async def cad_export(fmt: str, body: FeaturesIn):
    if fmt not in ("step", "stl", "brep", "iges"):
        raise HTTPException(400, "Desteklenmeyen biçim")
    try:
        data, errors = await run_in_threadpool(cad_engine.export, body.features, fmt)
    except ValueError as e:
        raise HTTPException(400, str(e))
    ext = {"step": "step", "stl": "stl", "brep": "brep", "iges": "igs"}[fmt]
    fname = f"{(body.name or 'model').replace(' ', '_')}.{ext}"
    return Response(data, media_type="application/octet-stream",
                    headers={"Content-Disposition": f'attachment; filename="{fname}"', "X-Feature-Errors": str(len(errors))})


@api_router.post("/cad/import")
async def cad_import(file: UploadFile = File(...)):
    ext = file.filename.rsplit(".", 1)[-1].lower()
    data = await file.read()
    try:
        brep = await run_in_threadpool(cad_engine.import_cad, data, ext)
    except Exception as e:
        raise HTTPException(400, f"Dosya okunamadı: {e}")
    return {"name": file.filename.rsplit(".", 1)[0], "brep": brep}


def _aci_hex(e):
    try:
        if e.dxf.hasattr("true_color"):
            return "#%06x" % e.dxf.true_color
        c = e.dxf.color
        if c in (0, 256):
            return None
        r, g, b = ezdxf.colors.aci2rgb(c)
        return "#%02x%02x%02x" % (r, g, b)
    except Exception:
        return None


def _ltype(e):
    """Our line type for a DXF line type name, e.g. CENTER2 or ACAD_ISO02W100."""
    n = str(e.dxf.get("linetype", "")).upper()
    iso = {"02": "Dashed", "03": "Dashed", "04": "Center", "05": "Phantom", "07": "Dot", "08": "Center", "10": "Center"}
    if n.startswith("ACAD_ISO"):
        return iso.get(n[8:10], "Continuous")
    for key, ours in (("HIDDEN", "Hidden"), ("DASHED", "Dashed"), ("CENTER", "Center"), ("DASHDOT", "Center"), ("PHANTOM", "Phantom"), ("DIVIDE", "Phantom"), ("DOT", "Dot")):
        if n.startswith(key):
            return ours
    return "Continuous"


def _dxf_entity(e, out):
    t = e.dxftype()
    base = {"layer": decode_dxf_unicode(e.dxf.get("layer", "0")), "color": _aci_hex(e)}
    if str(e.dxf.get("linetype", "BYLAYER")).upper() not in ("BYLAYER", "BYBLOCK"):
        base["ltype"] = _ltype(e)
    if e.dxf.get("lineweight", -1) > 0:
        base["lw"] = e.dxf.lineweight / 100
    xy = lambda p: [round(p[0], 6), round(p[1], 6)]
    if t == "LINE":
        out.append({**base, "type": "line", "p1": xy(e.dxf.start), "p2": xy(e.dxf.end)})
    elif t == "CIRCLE":
        out.append({**base, "type": "circle", "c": xy(e.dxf.center), "r": e.dxf.radius})
    elif t == "ARC":
        out.append({**base, "type": "arc", "c": xy(e.dxf.center), "r": e.dxf.radius,
                    "a0": math.radians(e.dxf.start_angle), "a1": math.radians(e.dxf.end_angle)})
    elif t in ("LWPOLYLINE", "POLYLINE"):
        lw = t == "LWPOLYLINE"
        pts = [xy(p) for p in (e.get_points("xy") if lw else [v.dxf.location for v in e.vertices])]
        bulges = [float(p[0]) for p in e.get_points("b")] if lw else [float(v.dxf.get("bulge", 0)) for v in e.vertices]
        ent = {**base, "type": "polyline", "pts": pts, "closed": bool(e.closed if lw else e.is_closed)}
        if any(abs(b) > 1e-9 for b in bulges):
            ent["bulges"] = bulges
        out.append(ent)
    elif t == "ELLIPSE":
        c, m = e.dxf.center, e.dxf.major_axis
        rx = math.hypot(m[0], m[1])
        out.append({**base, "type": "ellipse", "c": xy(c), "rx": rx, "ry": rx * e.dxf.ratio, "rot": math.atan2(m[1], m[0])})
    elif t == "SPLINE":
        pts = [xy(p) for p in e.flattening(0.05)]
        out.append({**base, "type": "polyline", "pts": pts, "closed": e.closed})
    elif t == "POINT":
        out.append({**base, "type": "point", "p": xy(e.dxf.location)})
    elif t in ("TEXT", "MTEXT"):
        txt = e.dxf.text if t == "TEXT" else e.plain_text()
        h = e.dxf.get("height", 2.5) if t == "TEXT" else e.dxf.get("char_height", 2.5)
        out.append({**base, "type": "text", "p": xy(e.dxf.insert), "h": h, "text": decode_dxf_unicode(txt),
                    "rot": math.radians(e.dxf.get("rotation", 0))})
    elif t in ("INSERT", "DIMENSION"):
        for v in e.virtual_entities():
            _dxf_entity(v, out)


@api_router.post("/dxf/import")
async def dxf_import(file: UploadFile = File(...)):
    data = await file.read()
    with tempfile.NamedTemporaryFile(suffix=".dxf") as tmp:
        tmp.write(data)
        tmp.flush()
        try:
            doc = ezdxf.readfile(tmp.name)
        except Exception:
            try:
                from ezdxf import recover
                doc, _ = recover.readfile(tmp.name)
            except Exception as e:
                raise HTTPException(400, f"DXF okunamadı: {e}")
    out: List[Any] = []
    for e in doc.modelspace():
        try:
            _dxf_entity(e, out)
        except Exception:
            continue
    layers = [{"name": decode_dxf_unicode(l.dxf.name), "color": _aci_hex(l) or "#ffffff", "ltype": _ltype(l),
               **({"lw": l.dxf.lineweight / 100} if l.dxf.get("lineweight", -3) > 0 else {})} for l in doc.layers]
    return {"entities": out, "layers": layers}


# ---------- projects (signed-in users only) ----------

def require_db():
    if db is None:
        raise HTTPException(503, "Bulut kaydı bu kurulumda açık değil")


def _project(doc, full=False):
    return Project(id=doc["id"], name=doc["name"], updated_at=doc["updated_at"], created_at=doc["created_at"],
                   doc=doc.get("doc") if full else None)


@api_router.get("/projects", response_model=List[Project], dependencies=[Depends(require_db)])
async def list_projects(user: dict = Depends(require_user)):
    docs = await db.projects.find({"user_id": user["user_id"]}, {"_id": 0, "doc": 0}).sort("updated_at", -1).to_list(500)
    return [_project(d) for d in docs]


@api_router.post("/projects", response_model=Project, dependencies=[Depends(require_db)])
async def create_project(body: ProjectIn, user: dict = Depends(require_user)):
    now = datetime.now(timezone.utc).isoformat()
    doc = {"id": str(uuid.uuid4()), "user_id": user["user_id"], "name": body.name, "doc": body.doc,
           "created_at": now, "updated_at": now}
    await db.projects.insert_one(doc)
    return _project(doc)


@api_router.get("/projects/{pid}", response_model=Project, dependencies=[Depends(require_db)])
async def get_project(pid: str, user: dict = Depends(require_user)):
    doc = await db.projects.find_one({"id": pid, "user_id": user["user_id"]}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Not found")
    return _project(doc, full=True)


@api_router.put("/projects/{pid}", response_model=Project, dependencies=[Depends(require_db)])
async def update_project(pid: str, body: ProjectIn, user: dict = Depends(require_user)):
    now = datetime.now(timezone.utc).isoformat()
    res = await db.projects.find_one_and_update({"id": pid, "user_id": user["user_id"]},
                                                {"$set": {"name": body.name, "doc": body.doc, "updated_at": now}},
                                                projection={"_id": 0, "doc": 0}, return_document=True)
    if not res:
        raise HTTPException(404, "Not found")
    return _project(res)


@api_router.delete("/projects/{pid}", dependencies=[Depends(require_db)])
async def delete_project(pid: str, user: dict = Depends(require_user)):
    r = await db.projects.delete_one({"id": pid, "user_id": user["user_id"]})
    if r.deleted_count == 0:
        raise HTTPException(404, "Not found")
    return {"ok": True}


# ---------- native desktop source ----------

def _native_files():
    files = []
    for p in sorted(NATIVE_DIR.rglob("*")):
        if p.is_file() and "build" not in p.relative_to(NATIVE_DIR).parts:
            files.append(p)
    return files


@api_router.get("/native/files")
async def native_files():
    return [{"path": str(p.relative_to(NATIVE_DIR)), "content": p.read_text(errors="replace"), "size": p.stat().st_size}
            for p in _native_files()]


@api_router.get("/native/zip")
async def native_zip():
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for p in _native_files():
            z.write(p, "opencad-native/" + str(p.relative_to(NATIVE_DIR)))
    return Response(buf.getvalue(), media_type="application/zip",
                    headers={"Content-Disposition": 'attachment; filename="opencad-native.zip"'})


app.include_router(api_router)
app.include_router(clerk_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition", "X-Feature-Errors"],
)

logging.basicConfig(level=logging.INFO)


# ---------- built web app (frontend/build), so one process serves the whole program ----------

WEB_DIR = Path(os.environ.get("OPENCAD_WEB_DIR") or ROOT_DIR.parent / "frontend" / "build")


@app.get("/{path:path}", include_in_schema=False)
async def web_app(path: str):
    if path == "api" or path.startswith("api/") or not WEB_DIR.is_dir():
        raise HTTPException(404, "Not found")
    f = (WEB_DIR / path).resolve()
    inside = f.is_relative_to(WEB_DIR.resolve())
    return FileResponse(f if inside and f.is_file() else WEB_DIR / "index.html")


@app.on_event("shutdown")
async def shutdown_db_client():
    if client:
        client.close()
