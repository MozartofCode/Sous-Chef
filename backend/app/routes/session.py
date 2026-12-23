import datetime

from fastapi import APIRouter, Depends, Request

from app import tokens
from app.coach.live_config import build_live_config
from app.coach.prompt import all_stage_messages, kickoff_text
from app.errors import ApiError
from app.rate_limit import client_address
from app.schemas import SessionRequest, SessionResponse
from app.settings import Settings, get_settings

router = APIRouter()

QUOTA_RETRY_SECONDS = 60


def _iso(dt: datetime.datetime) -> str:
    return dt.astimezone(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


# A plain "def" route: FastAPI runs it in a thread, so the blocking SDK call is fine.
@router.post("/api/session", response_model=SessionResponse)
def create_session(
    body: SessionRequest, request: Request, settings: Settings = Depends(get_settings)
) -> SessionResponse:
    retry_after = request.app.state.limiter.check(client_address(request))
    if retry_after is not None:
        raise ApiError(
            429,
            "rate_limited",
            "Too many sessions. Try again in a few minutes.",
            retry_after_seconds=retry_after,
        )

    resume_handle = body.resume_handle or None
    live_config = build_live_config(settings, resume_handle)

    try:
        # Looked up on the module at call time so tests can replace it.
        token = tokens.create_ephemeral_token(settings, live_config)
    except tokens.UpstreamQuotaError:
        raise ApiError(
            429,
            "upstream_quota",
            "The coach has reached today's free limit. Try again later.",
            retry_after_seconds=QUOTA_RETRY_SECONDS,
        ) from None
    except tokens.NotConfiguredError:
        raise ApiError(500, "internal_error", "The server is not set up yet.") from None
    except tokens.UpstreamError:
        raise ApiError(
            502, "upstream_error", "Couldn't reach the coach service. Try again."
        ) from None

    return SessionResponse(
        token=token.name,
        expires_at=_iso(token.expires_at),
        new_session_expires_at=_iso(token.new_session_expires_at),
        model=settings.gemini_live_model,
        api_version=settings.gemini_api_version,
        live_config=live_config,
        kickoff_text=kickoff_text(body.stage, is_resume=resume_handle is not None),
        stage_messages=all_stage_messages(),
    )
