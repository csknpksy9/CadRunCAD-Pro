"""What a machine can do: which directions its axes let the tool come from, and the angles they have to take."""
import math

import numpy as np

KINDS = {
    "m3": {"l": "3 eksen freze", "mill": 1}, "m4": {"l": "4 eksen freze", "mill": 1, "tilt": 1}, "m5": {"l": "5 eksen freze", "mill": 1, "tilt": 2, "five": 1},
    "t2": {"l": "2 eksen torna", "turn": 1}, "tc": {"l": "C eksenli torna", "turn": 1, "live": 1}, "ty": {"l": "C ve Y eksenli torna", "turn": 1, "live": 1, "y": 1},
    "mt": {"l": "Çok görevli tezgah", "turn": 1, "live": 1, "y": 1, "b": 1, "tilt": 2, "five": 1},
}
ANY = {"mill": 1, "turn": 1, "live": 1, "y": 1, "tilt": 2, "five": 1}  # no machine was chosen
FLAT = 1e-6


def of(mach):
    return KINDS.get((mach or {}).get("kind")) or ANY


def rotary(mach):
    """The axis of a 4-axis table: 0 for A (around X), 1 for B (around Y)"""
    return 1 if (mach or {}).get("ax") == "B" else 0


def plane(base, tilt):
    """A tilted plane seen from the main one: its origin, and its axes as the columns of a matrix."""
    A, B = (np.array([f["x"], np.cross(f["n"], f["x"]), f["n"]], float).T for f in (base, tilt))
    return {"o": A.T @ (np.array(tilt["o"], float) - np.array(base["o"], float)), "R": A.T @ B}


def turned(mach, t):
    """The angle of a 4-axis table that brings a direction upwards, degrees."""
    a = math.degrees(math.atan2(-t[1], t[2]) if rotary(mach) == 0 else math.atan2(t[0], t[2]))
    return a


def spun(mach, a):
    """Coordinates of the clamping → coordinates after the table has turned by a."""
    c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
    return np.array([[1, 0, 0], [0, c, s], [0, -s, c]]) if rotary(mach) == 0 else np.array([[c, 0, -s], [0, 1, 0], [s, 0, c]])


def swung(t):
    """Angles of C and B for a tool direction on a lathe; B is 0 along the axis of the spindle and 90 across it."""
    b = math.degrees(math.acos(max(-1.0, min(1.0, t[2]))))
    return (0.0 if math.hypot(t[0], t[1]) < FLAT else math.degrees(math.atan2(t[1], t[0])) % 360, b)


def check(job, mach):
    """Raises with the reason when the machine can not do this setup."""
    M = of(mach)
    name = M.get("l")
    if job.base is None:
        if job.kind == "turn" and not M.get("turn"):
            raise ValueError(f"Seçili tezgah ({name}) tornalama yapamaz. Tezgah penceresinden torna veya çok görevli tezgah seçin")
        if job.kind != "turn" and not M.get("mill"):
            raise ValueError(f"Seçili tezgahta ({name}) ayrı freze bağlaması olmaz. Torna bağlaması ekleyin, frezelenecek yönleri ona Frezeleme Yönü olarak bağlayın")
        return
    t = plane(job.base.frame.json(), job.frame.json())["R"][:, 2]
    if job.base.kind == "turn":
        if not M.get("live"):
            raise ValueError(f"Seçili tezgahta ({name}) canlı takım yok; frezeleme için C eksenli torna veya çok görevli tezgah seçin")
        if not M.get("tilt") and FLAT < abs(t[2]) < 1 - FLAT:
            raise ValueError(f"Bu yön eksene eğik ({swung(t)[1]:.4g}°). Seçili tezgahta ({name}) takım yalnızca alından veya çevreden gelebilir; eğik yön B eksenli çok görevli tezgah ister")
        if not M.get("tilt") and t[2] < -FLAT:
            raise ValueError("Takım bu yöne aynanın içinden gelirdi; parçayı ters bağlayın")
        if M.get("b"):
            b, (lo, hi) = swung(t)[1], limits(mach)
            if not lo - 1e-6 <= b <= hi + 1e-6:
                raise ValueError(f"B ekseni {b:.4g}° gerekiyor, tezgahın sınırı {lo:g}° ile {hi:g}° arasında. Parçayı ters bağlayın veya sınırı Tezgah penceresinden düzeltin")
        return
    if not M.get("tilt"):
        raise ValueError(f"Eğik düzlem {name} ile işlenemez. Tezgah penceresinden 4 veya 5 eksen seçin ya da bu yüz için ayrı bir bağlama ekleyin")
    if M["tilt"] == 1 and abs(t[rotary(mach)]) > FLAT:
        ax = "AB"[rotary(mach)]
        raise ValueError(f"{ax} ekseni bu yüzü yukarı getiremez: yüz, {'XY'[rotary(mach)]} eksenine paralel değil. 5 eksen seçin veya parçayı başka yöne bağlayın")


def limits(mach):
    v = lambda k, d: float((mach or {}).get(k) if (mach or {}).get(k) not in (None, "") else d)  # noqa: E731
    return v("bmin", -30), v("bmax", 210)
