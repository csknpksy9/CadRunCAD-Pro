"""Geometry of files that the page sent once. A model of many parts holds megabytes of it, and every rebuild needs it."""
import threading
from collections import OrderedDict

from cad_engine import Text

KEEP = 1 << 29  # characters
_texts, _lock = OrderedDict(), threading.Lock()


class Missing(Exception):
    """Texts that the page has to send again: this program was started anew, or let go of them."""


def keep(new):
    with _lock:
        for k, t in new.items():
            _texts[k] = Text(t)
            _texts.move_to_end(k)


def _trim():
    size = sum(map(len, _texts.values()))
    while size > KEEP and len(_texts) > 1:
        size -= len(_texts.popitem(last=False)[1])


def put_in(features):
    """Puts the texts back into features that hold {"text": id} in their place."""
    lost, used = [], []

    def walk(v):
        if isinstance(v, list):
            if v and isinstance(v[0], (dict, list)):
                for x in v:
                    walk(x)
            return
        if not isinstance(v, dict):
            return
        p = v.get("params")
        if not isinstance(p, dict):
            return
        t = p.get("brep")
        if isinstance(t, dict):
            k = t.get("text")
            if k in _texts:
                p["brep"] = _texts[k]
                used.append(k)
            else:
                lost.append(k)
        for k in ("features", "inst"):
            walk(p.get(k))
    with _lock:
        walk(features)
        for k in used:
            _texts.move_to_end(k)
        _trim()
    if lost:
        raise Missing(sorted(set(map(str, lost))))
