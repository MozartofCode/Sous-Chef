"""Environment configuration. See TECH_SPEC.md 4.3."""

from functools import lru_cache

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

APP_VERSION = "0.1.0"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # SecretStr keeps the key out of reprs, logs and tracebacks.
    gemini_api_key: SecretStr | None = None
    gemini_live_model: str = "gemini-4-live"
    gemini_api_version: str = "v1beta"
    coach_voice: str = "Kore"
    token_ttl_minutes: int = Field(default=30, ge=1, le=1199)
    # Kept as a plain string so the env value is a simple comma separated list.
    allowed_origins: str = "http://localhost:3000,https://localhost:3000"
    sessions_per_10_min: int = Field(default=10, ge=1)
    fake_tokens: bool = False

    @property
    def allowed_origins_list(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
