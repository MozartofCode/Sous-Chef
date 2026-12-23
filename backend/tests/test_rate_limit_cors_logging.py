import logging

from fastapi.testclient import TestClient

from app.main import create_app
from app.rate_limit import SlidingWindowLimiter
from tests.conftest import FAKE_KEY, make_settings


def test_eleventh_call_in_window_gives_429(client):
    for _ in range(10):
        assert client.post("/api/session", json={"stage": "gather"}).status_code == 200
    r = client.post("/api/session", json={"stage": "gather"})
    assert r.status_code == 429
    error = r.json()["error"]
    assert set(error) == {"code", "message", "retry_after_seconds"}
    assert error["code"] == "rate_limited"
    assert 1 <= error["retry_after_seconds"] <= 600
    assert r.headers["retry-after"] == str(error["retry_after_seconds"])


def test_limit_is_per_client_address_using_x_forwarded_for(client):
    a = {"X-Forwarded-For": "203.0.113.5, 10.0.0.1"}
    b = {"X-Forwarded-For": "203.0.113.6"}
    for _ in range(10):
        assert client.post("/api/session", json={"stage": "gather"}, headers=a).status_code == 200
    assert client.post("/api/session", json={"stage": "gather"}, headers=a).status_code == 429
    assert client.post("/api/session", json={"stage": "gather"}, headers=b).status_code == 200


def test_invalid_requests_and_other_routes_do_not_use_the_limit(client):
    for _ in range(15):
        assert client.post("/api/session", json={"stage": "nope"}).status_code == 400
        assert client.get("/api/health").status_code == 200
    assert client.post("/api/session", json={"stage": "gather"}).status_code == 200


def test_limit_comes_from_settings():
    client = TestClient(create_app(make_settings(sessions_per_10_min=2)))
    codes = [client.post("/api/session", json={"stage": "gather"}).status_code for _ in range(3)]
    assert codes == [200, 200, 429]


def test_sliding_window():
    now = [0.0]
    limiter = SlidingWindowLimiter(limit=2, window_seconds=600, clock=lambda: now[0])
    assert limiter.check("a") is None
    now[0] = 100.0
    assert limiter.check("a") is None
    now[0] = 200.0
    assert limiter.check("a") == 400
    assert limiter.check("b") is None
    now[0] = 600.0
    assert limiter.check("a") is None  # the hit at t=0 has left the window
    assert limiter.check("a") == 100


def test_cors_allows_only_configured_origins(client):
    ok = client.get("/api/health", headers={"Origin": "http://localhost:3000"})
    assert ok.headers["access-control-allow-origin"] == "http://localhost:3000"
    bad = client.get("/api/health", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in bad.headers


def test_cors_preflight(client):
    headers = {
        "Origin": "https://localhost:3000",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Content-Type",
    }
    r = client.options("/api/session", headers=headers)
    assert r.status_code == 200
    assert r.headers["access-control-allow-origin"] == "https://localhost:3000"
    assert set(r.headers["access-control-allow-methods"].replace(" ", "").split(",")) == {
        "GET",
        "POST",
    }

    headers["Access-Control-Request-Method"] = "DELETE"
    assert client.options("/api/session", headers=headers).status_code == 400


def test_cors_headers_on_error_responses(client):
    r = client.post(
        "/api/session", json={"stage": "nope"}, headers={"Origin": "http://localhost:3000"}
    )
    assert r.status_code == 400
    assert r.headers["access-control-allow-origin"] == "http://localhost:3000"


def test_allowed_origins_env_is_comma_separated():
    settings = make_settings(allowed_origins="https://a.example, https://b.example ,")
    assert settings.allowed_origins_list == ["https://a.example", "https://b.example"]


class _ListHandler(logging.Handler):
    def __init__(self):
        super().__init__()
        self.lines = []

    def emit(self, record):
        self.lines.append(record.getMessage())


def test_one_log_line_per_request_without_secrets(client):
    logger = logging.getLogger("sous_chef")
    handler = _ListHandler()
    logger.addHandler(handler)
    try:
        client.get("/api/health")
        body = client.post(
            "/api/session", json={"stage": "gather", "resume_handle": "handle-xyz"}
        ).json()
    finally:
        logger.removeHandler(handler)

    lines = handler.lines
    assert len(lines) == 2
    assert lines[0].startswith("GET /api/health 200 ")
    assert lines[1].startswith("POST /api/session 200 ")
    assert all(line.endswith("ms") for line in lines)
    text = "\n".join(lines)
    assert FAKE_KEY not in text
    assert body["token"] not in text
    assert "handle-xyz" not in text
    assert "Sous-Chef, a calm" not in text
