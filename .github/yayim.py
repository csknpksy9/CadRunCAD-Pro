"""Gives out a version for every system at the same moment. Started by yayim.yml whenever a package run on main ends, or by hand.

A commit on main comes out when the runs of all its packages have passed: one release with all files. Until then nobody gets anything.
If a newer commit takes the place of one that still waits for a Mac, the newer one comes out and holds the changes of both.
By hand with HEMEN=true: what is ready comes out at once, and the other packages join when they pass. For urgent fixes only."""
import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path

# workflow: (its artifact, endings of its files, whether a commit can do without the run)
PACKAGES = {
    "windows": ("CADRUN-Windows", ["CADRUN-Kurulum-{v}.exe"], False),
    "macos": ("CADRUN-Mac", ["CADRUN-Kurulum-{v}-Mac.dmg"], False),
    "linux": ("CADRUN-Linux", ["CADRUN-Kurulum-{v}-Linux.deb", "CADRUN-Kurulum-{v}-Linux.AppImage"], False),
    # a run without our own signing key has no artifact of this name: a package with a test key could not be updated by the next
    "mobile": ("CADRUN-Android", ["CADRUN-{v}-Android.apk"], True),
}
NOT_IN_PACKAGES = re.compile(r"^(docs/|\.github/|backend/tests/|[^/]+\.md$|dwg/)")


def newest(runs):
    """The state of each package run of a commit: success, running, failed, replaced (cancelled while it waited) or none."""
    out = {}
    for name in PACKAGES:
        mine = [r for r in runs if r["name"] == name and r["event"] == "push" and r["head_branch"] == "main"]
        if not mine:
            out[name] = ("none", None)
            continue
        r = max(mine, key=lambda r: r["id"])
        state = "running" if r["status"] != "completed" else {"success": "success", "cancelled": "replaced"}.get(r["conclusion"], "failed")
        out[name] = (state, r["id"])
    return out


def decide(states, released, by_hand=False, now=False, ahead=True, changed=True):
    """What to do with a commit. released: names of the files its release already has, None without a release."""
    needed = [n for n in PACKAGES if not (PACKAGES[n][2] and states[n][0] == "none")]
    open_ = [n for n in needed if states[n][0] != "success"]
    if released is not None:
        have = {n for n in needed if all(any(f.endswith(e.split("{v}")[1]) for f in released) for e in PACKAGES[n][1])}
        return ("publish", "late packages") if set(needed) - set(open_) - have else ("skip", "already out")
    if states["windows"][0] != "success":
        return "wait", "windows " + states["windows"][0]
    if now and by_hand:
        return "publish", "urgent"
    if open_:
        return "wait", ", ".join(f"{n} {states[n][0]}" for n in open_)
    if not by_hand and not ahead:
        return "skip", "a newer version is out"
    if not by_hand and not changed:
        return "skip", "nothing in the packages has changed since the newest version"
    return "publish", "all passed"


def held(sha, text):
    """Why a commit must not come out (yayim-tutulan.txt), None when it may."""
    for line in text.splitlines():
        start, _, why = line.partition(" ")
        if re.fullmatch(r"[0-9a-f]{7,40}", start) and sha.startswith(start):
            return why or "tutuluyor"
    return None


def notes(v, files, news, repo):
    """The text of the release, only with the systems that it has."""
    at = f"https://github.com/{repo}"
    got = lambda end: next((f"`{f.name}`" for f in files if f.name.endswith(end)), None)
    out = [f'**Windows 10/11 (64 bit):** aşağıdaki {got(".exe")} dosyasını indirip çalıştırın. Yönetici izni gerekmez. Dosya henüz imzalı olmadığı için Windows uyarı gösterebilir: "Ek bilgi", ardından "Yine de çalıştır".']
    en = ['download and run the `.exe` below. No administrator rights are needed. The installer is not signed yet; if Windows warns, choose "More info", then "Run anyway".']
    if got(".dmg"):
        out.append(f'**Mac (Apple Silicon, macOS 14 ve sonrası):** {got(".dmg")} dosyasını açıp CADRUN\'u Applications klasörüne sürükleyin. İlk açılışta macOS uyarı verir: [nasıl izin verileceği]({at}#mac).')
        en.append(f"On a Mac with Apple silicon use the `.dmg`; [how to open it the first time]({at}/blob/main/README.en.md#mac).")
    if got(".deb"):
        out.append(f'**Linux (64 bit):** Ubuntu 22.04, Debian 12, Pardus 23, Mint 21 ve sonrası için {got(".deb")}, öteki dağıtımlar için {got(".AppImage")}: [kurulum]({at}#linux).')
        en.append(f"On Linux use the `.deb` (Ubuntu, Debian, Mint) or the `.AppImage`; [how to install]({at}/blob/main/README.en.md#linux).")
    if got(".apk"):
        out.append(f'**Android (telefon ve tablet):** {got(".apk")}: [kurulum]({at}#android).')
        en.append(f"On Android use the `.apk`; [how to install]({at}/blob/main/README.en.md#android).")
    out.append(f"**Bu sürümde:** {news}")
    out.append(f"[Sürüm geçmişi]({at}/blob/main/SURUMLER.md) · [Eğitim kitabı ve kılavuzlar]({at}/tree/main/frontend/public/manual) · [Videolar]({at}/tree/videolar)")
    out.append("**English:** " + " ".join(en) + " The interface comes in English, German and Turkish, the manual also in Spanish.")
    sums = []
    for f in files:
        with open(f, "rb") as h:
            sums.append(f"`{hashlib.file_digest(h, 'sha256').hexdigest()}` ({f.name})")
    out.append("SHA-256: " + ", ".join(sums))
    return "\n\n".join(out) + "\n"


def news_of(table, v):
    """The third column of the row of this version in SURUMLER.md."""
    key = v.rsplit(".", 1)[0]
    for line in table.splitlines():
        cells = line.rstrip().removesuffix("|").split("|", 3)
        if len(cells) == 4 and cells[1].strip() == key:
            return cells[3].strip()
    return ""


def gh(*a, ok=False):
    r = subprocess.run(["gh", *a], capture_output=True, text=True)
    if r.returncode and not ok:
        sys.exit(f"::error::gh {' '.join(a[:3])}: {r.stderr.strip()}")
    return r.stdout if not r.returncode else None


def main():
    repo, sha, run, by_hand = os.environ["GH_REPO"], os.environ.get("SHA"), os.environ.get("RUN"), os.environ.get("BY_HAND") == "true"
    api = lambda path: json.loads(gh("api", f"repos/{repo}/{path}"))
    if run:
        r = api(f"actions/runs/{int(run)}")
        if r["name"] != "windows" or r["head_branch"] != "main" or r["event"] != "push":
            sys.exit("::error::Bu, main dalındaki bir windows çalışması değil")
        sha = r["head_sha"]
    if why := held(sha, Path(__file__).with_name("yayim-tutulan.txt").read_text(encoding="utf-8")):
        print(f"::warning::{sha[:7]} yayımlanmaz: {why}")
        return
    states = newest(api(f"actions/runs?head_sha={sha}&per_page=100")["workflow_runs"])
    releases = [r for r in api("releases?per_page=100") if not r["draft"]]
    mine = next((r for r in releases if r["target_commitish"] == sha), None)
    number = lambda r: tuple(map(int, re.fullmatch(r"v(\d+)\.(\d+)\.(\d+)", r["tag_name"]).groups()))
    top = max(releases, key=number, default=None)
    ahead = changed = True
    if top and not mine:
        c = api(f"compare/{top['tag_name']}...{sha}")
        ahead = c["status"] == "ahead"
        files = c.get("files", [])
        changed = len(files) >= 300 or any(not NOT_IN_PACKAGES.match(f["filename"]) for f in files)
    do, why = decide(states, None if mine is None else [a["name"] for a in mine["assets"]], by_hand, os.environ.get("HEMEN") == "true", ahead, changed)
    print(f"{sha[:7]}: {do} ({why})", {n: s for n, (s, _) in states.items()})
    if do == "wait":
        bad = [n for n, (s, _) in states.items() if s == "failed"]
        print(f"::{'warning' if bad else 'notice'}::Henüz yayımlanmadı, bütün paketler birlikte çıkacak: {why}")
    if do != "publish":
        return
    where, files, v = Path("paket"), [], None
    for name, (state, id_) in states.items():
        artifact, wanted, can_miss = PACKAGES[name]
        if state != "success":
            continue
        if can_miss and artifact not in [a["name"] for a in api(f"actions/runs/{id_}/artifacts?per_page=100")["artifacts"]]:
            continue
        gh("run", "download", str(id_), "--name", artifact, "--dir", str(where / name))
        got = sorted(p.name for p in (where / name).iterdir())
        if name == "windows":
            m = re.fullmatch(r"CADRUN-Kurulum-(\d+\.\d+\.\d+)\.exe", got[0]) if len(got) == 1 else None
            if not m:
                sys.exit(f"::error::Pakette tek kurulum dosyası bekleniyordu: {got}")
            v = m[1]
        want = [w.format(v=v) for w in wanted]
        if got != sorted(want):
            sys.exit(f"::error::{name} paketinde {want} bekleniyordu, {got} var")
        files += [where / name / w for w in want]
    table = gh("api", f"repos/{repo}/contents/SURUMLER.md?ref={sha}", "-H", "Accept: application/vnd.github.raw")
    Path("notes.md").write_text(notes(v, files, news_of(table, v), repo), encoding="utf-8")
    print(Path("notes.md").read_text(encoding="utf-8"))
    names, tag = [str(f) for f in files], f"v{v}"
    if mine:
        gh("release", "upload", tag, *names, "--clobber")
        gh("release", "edit", tag, "--notes-file", "notes.md")
    else:
        if any(r["tag_name"] == tag for r in releases):
            sys.exit(f"::error::{tag} başka bir değişiklikten yayımlanmış")
        latest = not top or tuple(map(int, v.split("."))) > number(top)
        # gh makes a draft, puts the files in, and opens it last: all of them appear at the same moment
        gh("release", "create", tag, *names, f"--latest={str(latest).lower()}", "--target", sha, "--title", f"CADRUN {v}", "--notes-file", "notes.md")
    print(f"::notice::{tag} yayımlandı: {', '.join(f.name for f in files)}")


if __name__ == "__main__":
    main()
