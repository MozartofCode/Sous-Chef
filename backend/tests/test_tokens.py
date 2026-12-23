"""The real SDK code path, with the network transport replaced.

These tests settle the "Verify at build time" items against the installed
google-genai: what request the SDK builds from our camelCase live config.
"""

import datetime
import json

import pytest
from google.genai import _api_client, errors, types

from app import tokens
from app.coach.live_config import build_live_config
from app.coach.prompt import build_system_instruction
from tests.conftest import FAKE_KEY, make_settings


def _camel(value):
    """The SDK leaves some nested keys in snake_case; the API accepts both."""
    if isinstance(value, dict):
        out = {}
        for key, item in value.items():
            head, *rest = key.split("_")
            out[head + "".join(part.title() for part in rest)] = _camel(item)
        return out
    if isinstance(value, list):
        return [_camel(item) for item in value]
    return value


class _FakeHttpResponse:
    def __init__(self, body):
        self.body = json.dumps(body)
        self.headers = {}


@pytest.fixture
def captured(monkeypatch):
    calls = []

    def fake_request(self, http_method, path, request_dict, http_options=None):
        calls.append(
            {"method": http_method, "path": path, "body": request_dict, "options": http_options}
        )
        return _FakeHttpResponse({"name": "auth_tokens/from-google"})

    monkeypatch.setattr(_api_client.BaseApiClient, "request", fake_request)
    return calls


def test_fake_tokens_never_touch_the_sdk(captured):
    settings = make_settings(fake_tokens=True, gemini_api_key=None)
    token = tokens.create_ephemeral_token(settings, build_live_config(settings))
    assert token.name == "auth_tokens/fake"
    assert captured == []


def test_missing_key_raises_not_configured(captured):
    settings = make_settings(fake_tokens=False, gemini_api_key=None)
    with pytest.raises(tokens.NotConfiguredError):
        tokens.create_ephemeral_token(settings, build_live_config(settings))
    assert captured == []


def test_request_sent_to_google(captured):
    settings = make_settings(fake_tokens=False, gemini_live_model="gemini-live-1")
    before = datetime.datetime.now(tz=datetime.UTC)
    token = tokens.create_ephemeral_token(settings, build_live_config(settings, "h-77"))

    assert token.name == "auth_tokens/from-google"
    assert len(captured) == 1
    call = captured[0]
    assert call["method"] == "post"
    assert call["path"] == "auth_tokens"
    assert call["options"].api_version == "v1beta"

    body = call["body"]
    assert body["uses"] == 1
    # No field mask: the whole config is locked (SDK tokens.py, "Global lock").
    assert "fieldMask" not in body

    expire = datetime.datetime.fromisoformat(body["expireTime"])
    new_session = datetime.datetime.fromisoformat(body["newSessionExpireTime"])
    assert datetime.timedelta(minutes=29) < expire - before <= datetime.timedelta(minutes=31)
    assert new_session - before <= datetime.timedelta(minutes=2)
    assert expire == token.expires_at
    assert new_session == token.new_session_expires_at

    setup = _camel(body["bidiGenerateContentSetup"])
    assert setup["model"] == "models/gemini-live-1"
    assert setup["systemInstruction"]["parts"][0]["text"] == build_system_instruction()
    # Read from the raw body: _camel would also rename the "from_stage" property.
    declaration = body["bidiGenerateContentSetup"]["tools"][0]["functionDeclarations"][0]
    assert declaration["name"] == "next_stage"
    assert "behavior" not in declaration
    assert declaration["parameters"]["properties"]["from_stage"]["enum"] == [
        "gather",
        "whisk",
        "move_phone",
        "melt_butter",
        "cook",
        "review",
    ]
    generation = setup["generationConfig"]
    assert generation["responseModalities"] == ["AUDIO"]
    voice = generation["speechConfig"]["voiceConfig"]["prebuiltVoiceConfig"]["voiceName"]
    assert voice == "Kore"
    assert "thinkingConfig" not in generation
    assert setup["proactivity"] == {"proactiveAudio": True, "proactiveVideo": True}
    assert setup["realtimeInputConfig"] == {
        "turnCoverage": "TURN_INCLUDES_AUDIO_ACTIVITY_AND_ALL_VIDEO"
    }
    assert setup["contextWindowCompression"] == {"slidingWindow": {}}
    assert setup["sessionResumption"] == {"handle": "h-77"}
    assert setup["outputAudioTranscription"] == {}

    assert FAKE_KEY not in json.dumps(body, default=str)


def test_live_config_is_valid_for_the_installed_sdk():
    # Every camelCase key we return must be a field the SDK knows.
    settings = make_settings()
    config = types.LiveConnectConfig.model_validate(build_live_config(settings, "h"))
    assert config.realtime_input_config.turn_coverage == (
        types.TurnCoverage.TURN_INCLUDES_AUDIO_ACTIVITY_AND_ALL_VIDEO
    )
    assert config.proactivity.proactive_video is True
    assert config.session_resumption.handle == "h"
    assert config.tools[0].function_declarations[0].behavior is None
    assert config.thinking_config is None


def _api_error(code, status):
    return errors.APIError(code, {"error": {"code": code, "status": status, "message": "raw"}})


@pytest.mark.parametrize(
    ("raised", "expected"),
    [
        (_api_error(429, "RESOURCE_EXHAUSTED"), tokens.UpstreamQuotaError),
        (_api_error(400, "INVALID_ARGUMENT"), tokens.UpstreamError),
        (_api_error(403, "PERMISSION_DENIED"), tokens.UpstreamError),
        (_api_error(500, "INTERNAL"), tokens.UpstreamError),
        (TimeoutError("slow"), tokens.UpstreamError),
    ],
)
def test_upstream_error_mapping(monkeypatch, caplog, raised, expected):
    def fail(self, *args, **kwargs):
        raise raised

    monkeypatch.setattr(_api_client.BaseApiClient, "request", fail)
    settings = make_settings(fake_tokens=False)
    with pytest.raises(expected) as info:
        tokens.create_ephemeral_token(settings, build_live_config(settings))
    # No chained cause: Google's raw text must not travel with the exception.
    assert info.value.__cause__ is None
    assert FAKE_KEY not in caplog.text
    assert "raw" not in caplog.text
