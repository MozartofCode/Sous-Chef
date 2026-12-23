from fastapi.testclient import TestClient

from app.main import create_app
from tests.conftest import make_settings


def test_health_matches_contract(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "model": "gemini-4-live", "version": "0.1.0"}


def test_model_comes_from_env_var():
    client = TestClient(create_app(make_settings(gemini_live_model="gemini-live-1")))
    assert client.get("/api/health").json()["model"] == "gemini-live-1"
    body = client.post("/api/session", json={"stage": "gather"}).json()
    assert body["model"] == "gemini-live-1"


def test_unknown_path_uses_error_shape(client):
    r = client.get("/api/nope")
    assert r.status_code == 404
    assert set(r.json()) == {"error"}
    assert set(r.json()["error"]) == {"code", "message"}


def test_unhandled_error_is_internal_error(client, monkeypatch):
    from app import tokens

    def boom(*_args, **_kwargs):
        raise RuntimeError("secret detail")

    monkeypatch.setattr(tokens, "create_ephemeral_token", boom)
    r = client.post("/api/session", json={"stage": "gather"})
    assert r.status_code == 500
    assert r.json()["error"]["code"] == "internal_error"
    assert "secret detail" not in r.text
