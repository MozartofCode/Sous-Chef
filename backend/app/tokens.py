"""Single-use Gemini Live tokens. The only module that talks to Google."""

import datetime
import logging
import warnings
from dataclasses import dataclass
from typing import Any

from app.settings import Settings

logger = logging.getLogger("sous_chef")

FAKE_TOKEN_NAME = "auth_tokens/fake"
NEW_SESSION_WINDOW = datetime.timedelta(minutes=1)


class UpstreamQuotaError(Exception):
    """Google refused the call because a quota is used up."""


class UpstreamError(Exception):
    """Google's token call failed for any other reason."""


class NotConfiguredError(Exception):
    """No API key on the server."""


@dataclass(frozen=True)
class EphemeralToken:
    name: str
    expires_at: datetime.datetime
    new_session_expires_at: datetime.datetime


def _times(settings: Settings) -> tuple[datetime.datetime, datetime.datetime]:
    now = datetime.datetime.now(tz=datetime.UTC)
    return (
        now + datetime.timedelta(minutes=settings.token_ttl_minutes),
        now + NEW_SESSION_WINDOW,
    )


def create_ephemeral_token(settings: Settings, live_config: dict[str, Any]) -> EphemeralToken:
    """Ask Google for a single-use token locked to this model and config.

    Tests replace this function; nothing else calls Google.
    """
    expires_at, new_session_expires_at = _times(settings)

    if settings.fake_tokens:
        return EphemeralToken(FAKE_TOKEN_NAME, expires_at, new_session_expires_at)

    if settings.gemini_api_key is None or not settings.gemini_api_key.get_secret_value():
        raise NotConfiguredError

    from google import genai
    from google.genai import errors as genai_errors
    from google.genai import types

    http_options = types.HttpOptions(api_version=settings.gemini_api_version)
    try:
        client = genai.Client(
            api_key=settings.gemini_api_key.get_secret_value(), http_options=http_options
        )
        with warnings.catch_warnings():
            # auth_tokens is flagged experimental in the SDK.
            warnings.simplefilter("ignore")
            token = client.auth_tokens.create(
                config=types.CreateAuthTokenConfig(
                    uses=1,
                    expire_time=expires_at,
                    new_session_expire_time=new_session_expires_at,
                    # lock_additional_fields is left unset on purpose: the SDK then
                    # sends no field mask and the whole config is locked.
                    live_connect_constraints=types.LiveConnectConstraints(
                        model=settings.gemini_live_model,
                        config=types.LiveConnectConfig.model_validate(live_config),
                    ),
                    http_options=http_options,
                )
            )
    except genai_errors.APIError as exc:
        # Log the code and status only. Never the message: it is Google's raw text.
        logger.warning("token call failed: code=%s status=%s", exc.code, exc.status)
        if exc.code == 429 or exc.status == "RESOURCE_EXHAUSTED":
            raise UpstreamQuotaError from None
        raise UpstreamError from None
    except Exception as exc:
        logger.warning("token call failed: %s", type(exc).__name__)
        raise UpstreamError from None

    if not token.name:
        raise UpstreamError("token response had no name")
    return EphemeralToken(token.name, expires_at, new_session_expires_at)
