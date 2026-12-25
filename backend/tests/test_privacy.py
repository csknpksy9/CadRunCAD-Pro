"""Nothing leaves the computer: what the page may reach, and who may use the local engine."""
import asyncio
import re
import sys
from pathlib import Path

from test_desktop import desktop

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
import server  # noqa: E402


def rules():
    return dict(p.split(" ", 1) for p in server.web_rules()["Content-Security-Policy"].split("; "))


def test_the_page_reaches_only_its_own_server(monkeypatch):
    monkeypatch.delenv("CLERK_SECRET_KEY", raising=False)
    assert not re.search(r"https?:|wss?:|\*", " ".join(rules().values()))
    assert rules()["connect-src"] == "'self' data: blob:"
    monkeypatch.setenv("CLERK_SECRET_KEY", "x")
    monkeypatch.setenv("CLERK_PUBLISHABLE_KEY", "pk_test_x")
    assert "clerk" in rules()["connect-src"]


def test_the_local_engine_answers_only_its_own_window():
    async def inner(scope, receive, send):
        await send({"type": "http.response.start", "status": 200, "headers": []})

    def ask(**headers):
        got = []

        async def send(m):
            got.append(m)
        asyncio.run(desktop.OwnPageOnly(inner, "http://127.0.0.1:48217")({"type": "http", "headers": [(k.encode(), v.encode()) for k, v in headers.items()]}, None, send))
        return got[0]["status"]
    own = "127.0.0.1:48217"
    assert ask(host=own) == 200 and ask(host=own, origin="http://" + own) == 200
    assert ask(host=own, origin="https://example.com") == 403 and ask(host=own, origin="null") == 403
    assert ask(host="example.com:48217") == 403  # a site whose name was pointed at this computer


def test_no_foreign_address_in_the_page():
    """An address that the page itself would open or load must be added here on purpose."""
    known = ("http://www.w3.org/", "http://schemas.")
    found = [(f.name, u) for f in (ROOT / "frontend" / "src").rglob("*.js*") if ".test." not in f.name
             for u in re.findall(r"(?:https?|wss?)://[^\s\"'`<>)]+", f.read_text(encoding="utf-8")) if not u.startswith(known)]
    assert found == []
