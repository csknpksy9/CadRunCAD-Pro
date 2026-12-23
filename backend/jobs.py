"""Analyses run one after the other beside the program, so that it stays usable, says how far it is and can stop them."""
import logging
import threading
import time
import uuid
from collections import OrderedDict

import cad_engine
import simulate

KEEP = 4  # results that stay at hand for cutting through them
_jobs, _lock, _turn = OrderedDict(), threading.Lock(), threading.Lock()


class Stopped(Exception):
    pass


def start(features, study):
    job = {"id": uuid.uuid4().hex, "state": "waiting", "part": 0.0, "text": "Sırada", "stop": False, "result": None, "keep": None, "t0": time.time(), "seen": time.time()}
    with _lock:
        _jobs[job["id"]] = job
        done = [k for k, j in _jobs.items() if j["state"] not in ("waiting", "running")]
        for k in done[:-KEEP]:
            del _jobs[k]
    threading.Thread(target=_work, args=(job, features, study), daemon=True).start()
    return job["id"]


def _work(job, features, study):
    def tell(part, text):
        if job["stop"] or time.time() - job["seen"] > 120:  # nobody asks any more
            raise Stopped
        job.update(part=round(max(job["part"], part), 3), text=text)
    with _turn:
        try:
            tell(0, "Model hazırlanıyor")
            job["state"] = "running"
            with cad_engine._lock:
                st = cad_engine.build_state(features)
            job["result"], job["keep"] = simulate.solve(st, study, {f["id"]: f.get("name", f["id"]) for f in features}, tell)
            job["result"]["seconds"] = round(time.time() - job["t0"], 1)
            job.update(state="done", part=1.0, text="Bitti")
        except Stopped:
            job.update(state="stopped", text="Durduruldu")
        except MemoryError:
            job.update(state="failed", text="Bellek yetmedi. Daha büyük eleman boyu seçin")
        except (ValueError, KeyError) as e:
            logging.info("analysis: %r", e)
            job.update(state="failed", text=str(e) if isinstance(e, ValueError) else f"Eksik bilgi: {e}")
        except Exception as e:
            logging.exception("analysis")
            job.update(state="failed", text=f"Analiz tamamlanamadı: {type(e).__name__}: {str(e)[:200]}")


def look(jid):
    """How far a job is; its result comes with the first answer after it is done."""
    job = _jobs[jid]
    job["seen"] = time.time()
    out = {k: job[k] for k in ("state", "part", "text")}
    if job["state"] == "done":
        out["result"] = job["result"]
    return out


def stop(jid):
    if jid in _jobs:
        _jobs[jid]["stop"] = True


def cut(jid, p):
    keep = _jobs[jid]["keep"]
    if keep is None:
        raise KeyError(jid)
    return simulate.cut(keep, p["o"], p["n"], p.get("field"), p.get("frame"))
