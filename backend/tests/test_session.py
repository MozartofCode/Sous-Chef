import datetime
import re

import pytest
from fastapi.testclient import TestClient

from app import tokens
from app.coach.prompt import all_stage_messages, build_system_instruction
from app.main import create_app
from tests.conftest import FAKE_KEY, make_settings

ISO_UTC = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")
STAGE_IDS = ["gather", "whisk", "move_phone", "melt_butter", "cook", "review"]
SESSION_FIELDS = {
    "token": str,
    "expires_at": str,
    "new_session_expires_at": str,
    "model": str,
    "api_version": str,
    "live_config": dict,
    "kickoff_text": str,
    "stage_messages": dict,
}


def _parse(ts: str) -> datetime.datetime:
    return datetime.datetime.strptime(ts, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=datetime.UTC)


def test_session_matches_contract_with_fake_tokens(client):
    r = client.post("/api/session", json={"stage": "gather", "resume_handle": None})
    assert r.status_code == 200
    body = r.json()

    assert set(body) == set(SESSION_FIELDS)
    for field, kind in SESSION_FIELDS.items():
        assert type(body[field]) is kind, field

    assert body["token"] == "auth_tokens/fake"
    assert body["model"] == "gemini-4-live"
    assert body["api_version"] == "v1beta"
    assert ISO_UTC.match(body["expires_at"])
    assert ISO_UTC.match(body["new_session_expires_at"])

    now = datetime.datetime.now(tz=datetime.UTC)
    assert 29 * 60 < (_parse(body["expires_at"]) - now).total_seconds() <= 30 * 60
    assert 0 < (_parse(body["new_session_expires_at"]) - now).total_seconds() <= 60

    assert body["live_config"]["systemInstruction"] == build_system_instruction()
    assert body["live_config"]["sessionResumption"] == {}
    assert body["kickoff_text"].startswith("[APP] Session started. Current stage: gather.")

    assert list(body["stage_messages"]) == STAGE_IDS
    assert body["stage_messages"] == all_stage_messages()
    for stage_id, text in body["stage_messages"].items():
        assert text.startswith(f"[APP] Current stage: {stage_id}. ")


def test_resume_handle_is_optional(client):
    r = client.post("/api/session", json={"stage": "whisk"})
    assert r.status_code == 200
    assert r.json()["live_config"]["sessionResumption"] == {}


def test_resume_handle_goes_into_live_config(client):
    r = client.post("/api/session", json={"stage": "cook", "resume_handle": "h-123"})
    body = r.json()
    assert body["live_config"]["sessionResumption"] == {"handle": "h-123"}
    assert body["kickoff_text"].startswith("[APP] Connection restored. Current stage: cook.")


@pytest.mark.parametrize(
    "payload",
    [
        {"stage": "bake"},
        {"stage": "done"},
        {},
        {"stage": None},
        {"stage": "gather", "resume_handle": 5},
    ],
)
def test_invalid_body_gives_400(client, payload):
    r = client.post("/api/session", json=payload)
    assert r.status_code == 400
    assert r.json() == {
        "error": {"code": "invalid_request", "message": "The request was not valid."}
    }


def test_bad_json_gives_400(client):
    r = client.post(
        "/api/session", content=b"{not json", headers={"Content-Type": "application/json"}
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "invalid_request"


def test_google_call_is_replaced_by_a_fake(monkeypatch):
    client = TestClient(create_app(make_settings(fake_tokens=False)))
    seen = {}

    def fake_create(settings, live_config):
        seen["live_config"] = live_config
        now = datetime.datetime(2026, 12, 22, 20, 15, tzinfo=datetime.UTC)
        return tokens.EphemeralToken(
            "auth_tokens/abc123",
            now + datetime.timedelta(minutes=30),
            now + datetime.timedelta(minutes=1),
        )

    monkeypatch.setattr(tokens, "create_ephemeral_token", fake_create)
    r = client.post("/api/session", json={"stage": "gather", "resume_handle": "h-9"})
    body = r.json()
    assert r.status_code == 200
    assert body["token"] == "auth_tokens/abc123"
    assert body["expires_at"] == "2026-12-22T20:45:00Z"
    assert body["new_session_expires_at"] == "2026-12-22T20:16:00Z"
    # The config locked into the token is the one returned to the browser.
    assert seen["live_config"] == body["live_config"]
    assert seen["live_config"]["sessionResumption"] == {"handle": "h-9"}


def test_quota_error_gives_429_upstream_quota(client, monkeypatch):
    def quota(*_args):
        raise tokens.UpstreamQuotaError

    monkeypatch.setattr(tokens, "create_ephemeral_token", quota)
    r = client.post("/api/session", json={"stage": "gather"})
    assert r.status_code == 429
    error = r.json()["error"]
    assert set(error) == {"code", "message", "retry_after_seconds"}
    assert error["code"] == "upstream_quota"
    assert isinstance(error["retry_after_seconds"], int)


def test_other_upstream_error_gives_502(client, monkeypatch):
    def broken(*_args):
        raise tokens.UpstreamError("raw google text")

    monkeypatch.setattr(tokens, "create_ephemeral_token", broken)
    r = client.post("/api/session", json={"stage": "gather"})
    assert r.status_code == 502
    error = r.json()["error"]
    assert set(error) == {"code", "message"}
    assert error["code"] == "upstream_error"
    assert "raw google text" not in r.text


def test_missing_key_gives_internal_error():
    client = TestClient(create_app(make_settings(fake_tokens=False, gemini_api_key=None)))
    r = client.post("/api/session", json={"stage": "gather"})
    assert r.status_code == 500
    assert r.json()["error"]["code"] == "internal_error"


def test_no_response_ever_contains_the_api_key(client, monkeypatch, caplog):
    caplog.set_level("DEBUG")
    responses = [
        client.get("/api/health"),
        client.get("/api/stages"),
        client.post("/api/session", json={"stage": "gather", "resume_handle": "h"}),
        client.post("/api/session", json={"stage": "nope"}),
    ]

    def quota(*_args):
        raise tokens.UpstreamQuotaError

    monkeypatch.setattr(tokens, "create_ephemeral_token", quota)
    responses.append(client.post("/api/session", json={"stage": "gather"}))

    for r in responses:
        assert FAKE_KEY not in r.text
        assert FAKE_KEY not in str(r.headers)
    assert FAKE_KEY not in caplog.text
    assert FAKE_KEY not in repr(make_settings())
