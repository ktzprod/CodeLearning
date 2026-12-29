"""Things an attacker could try against the server."""

import gzip

import pytest
from fastapi.testclient import TestClient
from uvicorn.middleware.proxy_headers import ProxyHeadersMiddleware

from app import accounts, auth, main
from app.shield import MAX_BODY, Shield

ZOE = {"username": "Zoe", "password": "banana-split", "consent": "self"}
JSON = {"content-type": "application/json"}


@pytest.fixture
def visitors(client):
    """Makes clients that come from other addresses."""
    return lambda address: TestClient(client.app, client=(address, 5000))


@pytest.mark.parametrize("path", ["/", "/api/me", "/api/nope", "/nope.txt"])
def test_every_answer_has_the_security_headers(client, path):
    headers = client.get(path).headers
    assert "default-src 'self'" in headers["content-security-policy"]
    assert "frame-ancestors 'none'" in headers["content-security-policy"]
    assert "'unsafe-eval'" not in headers["content-security-policy"]
    assert headers["x-content-type-options"] == "nosniff"
    assert "strict-transport-security" not in headers


def test_personal_answers_are_not_kept_by_browsers(learner):
    assert learner.get("/api/me").headers["cache-control"] == "no-store"


def test_https_is_remembered_when_it_is_used():
    with TestClient(Shield(main.app, https=True)) as client:
        assert "max-age" in client.get("/api/me").headers["strict-transport-security"]


def test_www_leads_to_the_short_address():
    with TestClient(Shield(main.app, https=True), base_url="https://www.site.test", follow_redirects=False) as client:
        answer = client.get("/learn/caf%C3%A9?a=1")
    assert (answer.status_code, answer.headers["location"]) == (308, "https://site.test/learn/caf%C3%A9?a=1")


def test_visits_without_encryption_are_led_to_https():
    with TestClient(Shield(main.app, https=True), base_url="http://site.test", follow_redirects=False) as client:
        answer = client.get("/privacy", headers={"x-forwarded-proto": "http"})
        assert (answer.status_code, answer.headers["location"]) == (308, "https://site.test/privacy")
        for headers in ({"x-forwarded-proto": "https"}, {}):  # already safe, or tried on this computer
            assert client.get("/api/health", headers=headers).status_code == 200


def test_the_visitor_is_known_behind_a_tunnel():
    seen = []

    async def app(scope, receive, send):
        seen.append(scope["client"][0])

    # Cloudflare adds the real address after whatever the visitor claims.
    behind = ProxyHeadersMiddleware(app, trusted_hosts="127.0.0.1")
    with pytest.raises(AssertionError):  # the little app never answers
        TestClient(behind, client=("127.0.0.1", 5000)).get("/", headers={"x-forwarded-for": "1.1.1.1, 9.9.9.9"})
    assert seen == ["9.9.9.9"]


@pytest.mark.parametrize("site", ["cross-site", "same-site"])
def test_other_websites_cannot_act_for_a_learner(learner, site):
    assert learner.post("/api/logout", headers={"sec-fetch-site": site}).status_code == 403
    assert learner.get("/api/me", headers={"sec-fetch-site": site}).status_code == 200


def test_huge_requests_are_refused(learner):
    path = "/api/exercises/hello/code"
    assert learner.put(path, json={"code": "x" * MAX_BODY}).status_code == 413
    pieces = (b"x" * 50_000 for _ in range(10))  # sent without telling the length
    assert learner.put(path, content=pieces, headers=JSON).status_code == 413
    assert learner.put(path, content=iter([b'{"code":', b'"ok"}']), headers=JSON).status_code == 204
    assert learner.get("/api/exercises/hello").json()["code"] == "ok"


def test_the_longest_program_fits_whatever_its_letters(learner):
    assert learner.put("/api/exercises/hello/code", json={"code": "é" * 20_000}).status_code == 204


def test_refused_passwords_are_not_repeated(client):
    answer = client.post("/api/signup", json={"username": "Zoe", "password": "secret", "consent": "self"})
    assert answer.status_code == 422
    assert "secret" not in answer.text


@pytest.mark.parametrize(("method", "path", "body"), [
    ("POST", "/api/login", rb'{"username": "Zoe", "password": "\ud800-banana"}'),
    ("POST", "/api/login", rb'{"username": "\ud800", "password": "banana-split"}'),
    ("POST", "/api/signup", rb'{"username": "Zed", "password": "\ud800-banana", "consent": "self"}'),
    ("PUT", "/api/exercises/hello/code", rb'{"code": "\ud800"}'),
])
def test_broken_letters_are_refused(learner, method, path, body):
    assert learner.request(method, path, content=body, headers=JSON).status_code == 422


@pytest.mark.parametrize("path", [
    "/%00", "/%5c%5ccomputer%5cshare%5cx.txt", "/C:%2fWindows%2fwin.ini", "/..%2f..%2fserver%2fapp%2fmain.py",
    "/assets/..%5c..%5cpackage.json", "/.env", "//computer/share/x.txt",
])
def test_strange_addresses_never_reach_the_disk(client, path, tmp_path, monkeypatch):
    (tmp_path / "index.html").write_text("the page")
    monkeypatch.setattr(main, "SITE", tmp_path)
    answer = client.get(path)
    assert answer.status_code == 404 or answer.text == "the page"


def test_site_files_are_served(client, tmp_path, monkeypatch):
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "index-B_x-1.js").write_text("1")
    monkeypatch.setattr(main, "SITE", tmp_path)
    assert client.get("/assets/index-B_x-1.js").text == "1"


def test_python_is_sent_small_and_only_once(client, tmp_path, monkeypatch):
    folder = tmp_path / "pyodide" / "1.2.3"
    folder.mkdir(parents=True)
    (folder / "python.wasm").write_bytes(b"python" * 100)
    (folder / "python.wasm.gz").write_bytes(gzip.compress(b"python" * 100))
    monkeypatch.setattr(main, "SITE", tmp_path)
    small = client.get("/pyodide/1.2.3/python.wasm", headers={"accept-encoding": "gzip, br"})
    plain = client.get("/pyodide/1.2.3/python.wasm", headers={"accept-encoding": "identity"})
    assert small.content == plain.content == b"python" * 100
    assert (small.headers["content-encoding"], plain.headers.get("content-encoding")) == ("gzip", None)
    for answer in (small, plain):
        assert "immutable" in answer.headers["cache-control"]
        assert answer.headers["content-type"] == "application/wasm"
        assert answer.headers["vary"] == "Accept-Encoding"


@pytest.mark.parametrize("path", ["/", "/learn/hello", "/api/health"])
def test_monitors_may_ask_without_wanting_the_page(client, tmp_path, monkeypatch, path):
    (tmp_path / "index.html").write_text("page")
    monkeypatch.setattr(main, "SITE", tmp_path)
    answer = client.head(path)
    assert (answer.status_code, answer.content) == (200, b"")


def test_a_stranger_cannot_lock_a_learner_out(learner, visitors):
    stranger, zoe = visitors("10.0.0.1"), visitors("10.0.0.2")
    for _ in range(9):
        last = stranger.post("/api/login", json={**ZOE, "password": "wrong"})
    assert last.status_code == 429
    assert zoe.post("/api/login", json=ZOE).status_code == 200


def test_guessing_from_many_addresses_is_blocked(learner, visitors):
    accounts.guard.name_anywhere.tries, before = 3, accounts.guard.name_anywhere.tries
    try:
        answers = [visitors(f"10.0.0.{i}").post("/api/login", json={**ZOE, "password": "wrong"}).status_code
                   for i in range(4)]
    finally:
        accounts.guard.name_anywhere.tries = before
    assert answers == [401, 401, 401, 429]


def test_one_address_cannot_make_accounts_without_end(client, visitors, monkeypatch):
    monkeypatch.setattr(accounts.sign_ups, "tries", 2)
    codes = [client.post("/api/signup", json={**ZOE, "username": f"bot{i}"}).status_code for i in range(3)]
    assert codes == [201, 201, 429]
    assert visitors("10.0.0.3").post("/api/signup", json=ZOE).status_code == 201


def test_good_log_ins_are_never_blocked(learner):
    assert {learner.post("/api/login", json=ZOE).status_code for _ in range(12)} == {200}


def test_a_limit_ends_and_forgets(monkeypatch):
    now = [0.0]
    monkeypatch.setattr(auth.time, "monotonic", lambda: now[0])
    limit = auth.Limit(1, 60)
    assert limit.allow("a") and not limit.allow("a")
    for i in range(10_001):
        limit.allow(i)
    assert not limit.allow("a")  # many other names do not free this one
    now[0] = 61
    assert limit.allow("a")
    assert len(limit._times) < 10
