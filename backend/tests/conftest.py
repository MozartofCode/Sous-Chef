import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.settings import Settings

FAKE_KEY = "test-key-never-real-123"


def make_settings(**overrides) -> Settings:
    # _env_file=None: tests never read backend/.env.
    values = {"fake_tokens": True, "gemini_api_key": FAKE_KEY}
    values.update(overrides)
    return Settings(_env_file=None, **values)


@pytest.fixture(autouse=True)
def _clean_env(monkeypatch):
    for name in (
        "GEMINI_API_KEY",
        "GEMINI_LIVE_MODEL",
        "GEMINI_API_VERSION",
        "COACH_VOICE",
        "TOKEN_TTL_MINUTES",
        "ALLOWED_ORIGINS",
        "SESSIONS_PER_10_MIN",
        "FAKE_TOKENS",
    ):
        monkeypatch.delenv(name, raising=False)


@pytest.fixture
def settings() -> Settings:
    return make_settings()


@pytest.fixture
def client(settings) -> TestClient:
    return TestClient(create_app(settings))
