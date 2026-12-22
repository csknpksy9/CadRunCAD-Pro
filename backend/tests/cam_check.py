"""Cuts the raw stock with the moves of a path, on a grid of heights, independently of how the path was made."""
import math

import numpy as np
from numba import njit

from cam.drop import Dropper
from cam.path import arc_points


@njit
def _stamp(H, x0, y0, c, S, R, rc, slope, tip, hit):
    nx, ny = H.shape
    for q in range(S.shape[0]):
        px, py, pz, rapid = S[q]
        for i in range(max(0, int((px - R - x0) / c)), min(nx - 1, int((px + R - x0) / c) + 1) + 1):
            for j in range(max(0, int((py - R - y0) / c)), min(ny - 1, int((py + R - y0) / c) + 1) + 1):
                d = math.hypot(x0 + i * c - px, y0 + j * c - py)
                if d > R:
                    continue
                h = pz
                if rc > 0 and d > R - rc:
                    h += rc - math.sqrt(max(0.0, rc * rc - (d - R + rc) ** 2))
                if slope > 0 and d > tip:
                    h += (d - tip) * slope
                if h < H[i, j]:
                    if rapid and H[i, j] - h > hit[0]:
                        hit[0], hit[1], hit[2], hit[3] = H[i, j] - h, px, py, pz
                    H[i, j] = h


def samples(moves, step):
    out, at = [], None
    for m in moves:
        if m[0] == "comp":
            continue
        P = arc_points(m, at, chord=0.002) if m[0] in (2, 3) else [tuple(m[1:4])]
        for p in P:
            if at is not None:
                n = max(1, math.ceil(math.dist(at[:2], p[:2]) / step), math.ceil(abs(p[2] - at[2]) / 1.0))
                t = np.linspace(0, 1, n + 1)[1:, None]
                out.append(np.c_[np.array(at) + t * (np.array(p) - np.array(at)), np.full(n, float(m[0] == 0))])
            at = p
    return np.concatenate(out)


class Block:
    def __init__(self, job, c=0.5):
        self.c, b = c, job.box
        self.floor = b[2]
        self.x0, self.y0 = b[0] + c / 3, b[1] + c / 3
        nx, ny = int((b[3] - self.x0) / c) + 1, int((b[4] - self.y0) / c) + 1
        X, Y = np.meshgrid(self.x0 + np.arange(nx) * c, self.y0 + np.arange(ny) * c, indexing="ij")
        self.P = np.c_[X.ravel(), Y.ravel()]
        self.part = Dropper(job.mesh.tris, job.mesh.n, 1e-4, 0, b[2])(self.P).reshape(nx, ny)
        self.H = np.full((nx, ny), float(b[5]))
        self.hit = np.zeros(4)

    def cut(self, moves, tool, step=0.1):
        R, k = tool["d"] / 2 - 0.006, tool["k"]
        slope = 1 / math.tan(math.radians(tool.get("ang", 118) / 2)) if k in ("drill", "spot", "chamfer") else 0
        _stamp(self.H, self.x0, self.y0, self.c, samples(moves, step), R, {"ball": R, "bull": tool.get("rc", 0)}.get(k, 0.0), slope, tool.get("tip", 0) / 2, self.hit)

    def gouge(self):
        """How deep the part itself was cut, at worst."""
        on = self.part > self.floor + 1e-6
        return float((self.part - self.H)[on].max())

    def left(self, mask=None):
        d = self.H - self.part
        return d if mask is None else d[mask]
