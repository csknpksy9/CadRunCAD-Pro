import logging
import math
import os
import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import quote

from dotenv import load_dotenv
from fastapi import APIRouter, Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, model_validator
from starlette.concurrency import run_in_threadpool
from starlette.middleware.cors import CORSMiddleware

import cad_engine
import cam.job as cam
import cam.pbq as pbq
import drawing
import dxf_read
import dxf_write
import jobs
import prepare
import exchange
import native_cad
import pdf_read
import texts

try:  # launched as `backend.server` (the default)
    from backend.clerk_auth import clerk_config, clerk_router, require_user
except ModuleNotFoundError:  # launched from inside backend/ as `server`
    from clerk_auth import clerk_config, clerk_router, require_user

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

# Cloud projects are optional: without MONGO_URL everything except /projects works.
client = AsyncIOMotorClient(os.environ["MONGO_URL"]) if os.environ.get("MONGO_URL") else None
db = client[os.environ.get("DB_NAME", "opencad")] if client else None

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)  # those pages load scripts from another company
api_router = APIRouter(prefix="/api")


@app.exception_handler(texts.Missing)
async def texts_missing(request, e):
    return JSONResponse({"detail": "Model yeniden gönderilmeli", "missing": e.args[0]}, 428)


class FeaturesIn(BaseModel):
    features: List[dict]
    texts: Dict[str, str] = {}  # geometry of files that the page has not sent before: id → text; features hold {"text": id} instead

    @model_validator(mode="after")
    def with_texts(self):  # `texts` here is the module
        texts.keep(self.texts)
        self.texts = {}
        texts.put_in(self.features)
        return self
    name: Optional[str] = "model"
    title: Optional[str] = None  # what the model is called in the file, where it has a name of its own
    pmi: List[dict] = []  # sizes and tolerances of the model, see gdt.py
    looks: dict = {}
    paint: List[dict] = []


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
    return {"message": "CADRUN API"}


@api_router.post("/cad/build")
async def cad_build(body: FeaturesIn):
    return JSONResponse(await run_in_threadpool(cad_engine.build, body.features))


class PictureIn(FeaturesIn):
    have: List[str] = []
    wait: Optional[float] = None


@api_router.post("/cad/picture")
async def cad_picture(body: PictureIn):
    return Response(await run_in_threadpool(cad_engine.picture, body.features, body.have, body.wait), media_type="application/octet-stream")


class DrawingIn(FeaturesIn):
    views: List[dict]


@api_router.post("/cad/drawing")
async def cad_drawing(body: DrawingIn):
    try:
        return await run_in_threadpool(drawing.drawing, body.features, body.views)
    except (ValueError, KeyError) as e:
        raise HTTPException(400, str(e))


class EdgesIn(FeaturesIn):
    plane: dict
    refs: List[dict]


@api_router.post("/cad/project")
async def cad_project(body: EdgesIn):
    try:
        return await run_in_threadpool(cad_engine.project, body.features, body.plane, body.refs)
    except (ValueError, KeyError) as e:
        raise HTTPException(400, str(e))


class AreasIn(FeaturesIn):
    sketch: str


@api_router.post("/cad/areas")
async def cad_areas(body: AreasIn):
    try:
        return await run_in_threadpool(cad_engine.areas, body.features, body.sketch)
    except (ValueError, KeyError) as e:
        raise HTTPException(400, str(e))


class FlatIn(FeaturesIn):
    params: dict


@api_router.post("/cad/flat")
async def cad_flat(body: FlatIn):
    try:
        return await run_in_threadpool(cad_engine.flat_pattern, body.features, body.params)
    except (ValueError, KeyError) as e:
        raise HTTPException(400, str(e))


class EvaluateIn(FeaturesIn):
    params: dict = {}


@api_router.post("/cad/evaluate/{kind}")
async def cad_evaluate(kind: str, body: EvaluateIn):
    try:
        return await run_in_threadpool(cad_engine.evaluated, body.features, kind, body.params)
    except (ValueError, KeyError) as e:
        raise HTTPException(400, str(e))


class MeshWorkIn(BaseModel):
    positions: list[float] = []
    features: list[dict] = []
    target: str = ""
    params: dict = {}


@api_router.post("/cad/mesh/{op}")
async def cad_mesh(op: str, body: MeshWorkIn):
    try:
        return await run_in_threadpool(cad_engine.meshed, op, body)
    except (ValueError, KeyError) as e:
        raise HTTPException(400, str(e))


class ClashIn(FeaturesIn):
    clearance: float = 0


@api_router.post("/cad/clashes")
async def cad_clashes(body: ClashIn):
    return await run_in_threadpool(cad_engine.clashes, body.features, body.clearance)


class CamIn(FeaturesIn):
    setup: dict
    ops: List[dict] = []
    tools: List[dict] = []
    mach: Optional[dict] = None


class ProgramIn(FeaturesIn):
    cam: dict
    setups: List[dict]


async def cam_answer(work, *a):
    try:
        return await run_in_threadpool(work, *a)
    except (ValueError, KeyError) as e:
        raise HTTPException(400, str(e))


@api_router.post("/cam/features")
async def cam_features(body: CamIn):
    return await cam_answer(cam.recognise, body.features, body.setup, body.mach)


@api_router.post("/cam/paths")
async def cam_paths(body: CamIn):
    return await cam_answer(cam.compute, body.features, body.setup, body.ops, body.tools, body.mach)


@api_router.post("/cam/program")
async def cam_program(body: ProgramIn):
    return await cam_answer(cam.program, body.features, body.cam, body.setups)


@api_router.post("/cam/mazatrol")
async def cam_mazatrol(file: UploadFile = File(...)):
    """A program saved at a Mazatrol control, as text"""
    text, notes = await cam_answer(pbq.read, await file.read(4_000_000))
    return {"text": text, "notes": notes}


# ---------- analysis ----------

class StudyIn(FeaturesIn):
    study: dict


@api_router.post("/cae/run")
async def cae_run(body: StudyIn):
    return {"job": jobs.start(body.features, body.study)}


@api_router.get("/cae/job/{jid}")
async def cae_job(jid: str):
    try:
        return await run_in_threadpool(jobs.look, jid)
    except KeyError:
        raise HTTPException(404, "Bu analiz artık bellekte yok; yeniden çalıştırın")


@api_router.delete("/cae/job/{jid}")
async def cae_stop(jid: str):
    jobs.stop(jid)
    return {"ok": True}


@api_router.post("/cae/job/{jid}/cut")
async def cae_cut(jid: str, body: dict):
    try:
        return await run_in_threadpool(jobs.cut, jid, body)
    except KeyError:
        raise HTTPException(404, "Bu analiz artık bellekte yok; yeniden çalıştırın")
    except (ValueError, IndexError) as e:
        raise HTTPException(400, str(e))


@api_router.post("/cae/check")
async def cae_check(body: FeaturesIn):
    return await run_in_threadpool(cad_engine.with_state, body.features, prepare.check)


class SmallIn(FeaturesIn):
    hole: float = 0
    fillet: float = 0


@api_router.post("/cae/small")
async def cae_small(body: SmallIn):
    return await run_in_threadpool(cad_engine.with_state, body.features, lambda st: prepare.small(st, {"hole": body.hole, "fillet": body.fillet}))


@api_router.post("/cad/export/{fmt}")
async def cad_export(fmt: str, body: FeaturesIn):
    if fmt not in ("step", "stl", "brep", "iges", *exchange.MESHES):
        raise HTTPException(400, "Desteklenmeyen biçim")
    try:
        data, errors = await run_in_threadpool(cad_engine.export, body.features, fmt, body.pmi, body.looks, body.paint, body.title)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        logging.exception("export %s", fmt)
        raise HTTPException(500, f"{fmt.upper()} dosyası oluşturulamadı: {e}")
    ext = {"step": "step", "stl": "stl", "brep": "brep", "iges": "igs"}.get(fmt, fmt)
    fname = quote(f"{(body.name or 'model').replace(' ', '_')}.{ext}", safe="", errors="replace")  # a header holds only plain letters
    return Response(data, media_type="application/octet-stream",
                    headers={"Content-Disposition": f"attachment; filename=\"model.{ext}\"; filename*=UTF-8''{fname}", "X-Feature-Errors": str(len(errors))})


@api_router.post("/cad/import")
async def cad_import(file: UploadFile = File(...)):
    ext = file.filename.rsplit(".", 1)[-1].lower()
    data = await file.read()
    try:
        brep = await run_in_threadpool(cad_engine.import_cad, data, ext)
    except Exception as e:
        raise HTTPException(400, f"Dosya okunamadı: {e}")
    return {"name": file.filename.rsplit(".", 1)[0], "brep": brep}


@api_router.post("/cad/assembly")
async def cad_assembly(file: UploadFile = File(...), beside: List[UploadFile] = File([])):
    """Parts and where they stand: { parts, components, notes }. The assemblies of closed programs come with their part files `beside`."""
    ext, data = file.filename.rsplit(".", 1)[-1].lower(), await file.read()
    try:
        if ext in native_cad.EXT:
            return await run_in_threadpool(native_cad.read, [(file.filename, data), *[(f.filename, await f.read()) for f in beside]])
        return await run_in_threadpool(exchange.import_assembly, data, ext)
    except Exception as e:
        logging.info("assembly import: %r", e)
        raise HTTPException(400, f"Dosya okunamadı: {e}")


class MeshIn(BaseModel):
    positions: List[float]


@api_router.post("/cad/solidify")
async def cad_solidify(body: MeshIn):
    try:
        return {"brep": await run_in_threadpool(exchange.solid_from_mesh, body.positions)}
    except ValueError as e:
        raise HTTPException(400, str(e))


@api_router.post("/pdf/import")
async def pdf_import(file: UploadFile = File(...)):
    data = await file.read()
    try:
        return await run_in_threadpool(pdf_read.read, data)
    except Exception as e:
        logging.info("pdf import: %r", e)
        raise HTTPException(400, f"PDF okunamadı: {e}")


@api_router.post("/dxf/import")
async def dxf_import(file: UploadFile = File(...)):
    data = await file.read()

    def work():
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "a.dxf")
            Path(path).write_bytes(data)
            return dxf_read.read(path)
    try:
        return await run_in_threadpool(work)
    except Exception as e:
        raise HTTPException(400, f"DXF okunamadı: {e}")


@api_router.post("/dxf/export")
async def dxf_export(body: dict):
    try:
        return Response(await run_in_threadpool(dxf_write.write, body), media_type="application/dxf")
    except Exception as e:
        logging.exception("dxf export")
        raise HTTPException(400, f"DXF yazılamadı: {type(e).__name__}: {e}")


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


app.include_router(api_router)
app.include_router(clerk_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=[o.strip() for o in os.environ.get("CORS_ORIGINS", "").split(",") if o.strip()],  # other sites may not use this server
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition", "X-Feature-Errors"],
)

logging.basicConfig(level=logging.INFO)


# ---------- built web app (frontend/build), so one process serves the whole program ----------

WEB_DIR = Path(os.environ.get("CADRUN_WEB_DIR") or ROOT_DIR.parent / "frontend" / "build")


def web_rules():
    """Headers of the page. The browser itself then refuses to load from or send to any address but this server's,
    whatever a drawing, a picture or a package in the page tries. Only a server with sign-in adds the addresses of Clerk."""
    clerk = " https://*.clerk.accounts.dev https://*.clerk.com https://challenges.cloudflare.com" if clerk_config()["enabled"] else ""
    code = "'unsafe-eval'" if os.environ.get("CADRUN_DESKTOP") else "'wasm-unsafe-eval'"  # the desktop window calls the page through eval
    csp = {
        "default-src": "'self'",
        "script-src": f"'self' {code}{clerk}",
        "style-src": "'self' 'unsafe-inline'",
        "img-src": f"'self' data: blob:{clerk}",
        "font-src": "'self' data:",
        "connect-src": f"'self' data: blob:{clerk}",
        "worker-src": "'self' blob:",
        "frame-src": f"'self' blob:{clerk}",
        "object-src": "'none'",
        "base-uri": "'none'",
        "form-action": f"'self'{clerk}",
    }
    return {"Content-Security-Policy": "; ".join(f"{k} {v}" for k, v in csp.items()), "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff"}


@app.get("/{path:path}", include_in_schema=False)
async def web_app(path: str):
    if path == "api" or path.startswith("api/") or not WEB_DIR.is_dir():
        raise HTTPException(404, "Not found")
    f = (WEB_DIR / path).resolve()
    inside = f.is_relative_to(WEB_DIR.resolve())
    if inside and f.is_file() and f.suffix == ".pdf":  # the manual: the rules of the page would keep the browser's PDF viewer out
        return FileResponse(f, headers={"X-Content-Type-Options": "nosniff"})
    return FileResponse(f if inside and f.is_file() else WEB_DIR / "index.html", headers=web_rules())


@app.on_event("shutdown")
async def shutdown_db_client():
    if client:
        client.close()
