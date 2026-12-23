"""Sous-Chef backend: token service and coach brain. Stateless."""

import logging
import time

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.errors import error_response, install_error_handlers
from app.rate_limit import SlidingWindowLimiter
from app.routes import health, session, stages
from app.settings import APP_VERSION, Settings, get_settings

logger = logging.getLogger("sous_chef")


def create_app(settings: Settings | None = None) -> FastAPI:
    if settings is None:
        settings = get_settings()

    if not logger.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
        logger.addHandler(handler)
        logger.setLevel(logging.INFO)
        logger.propagate = False

    app = FastAPI(title="Sous-Chef backend", version=APP_VERSION, docs_url=None, redoc_url=None)
    app.dependency_overrides[get_settings] = lambda: settings
    app.state.limiter = SlidingWindowLimiter(settings.sessions_per_10_min)

    if settings.fake_tokens:
        logger.warning("FAKE_TOKENS=1: returning fake tokens, Google is not called")
    elif settings.gemini_api_key is None:
        logger.warning("GEMINI_API_KEY is not set: /api/session will return internal_error")

    install_error_handlers(app)

    # One line per request. Never the key, a token, or the prompt: no bodies,
    # headers or query strings are logged.
    @app.middleware("http")
    async def log_requests(request: Request, call_next):
        start = time.perf_counter()
        try:
            response = await call_next(request)
        except Exception as exc:
            logger.error("unhandled error: %s", type(exc).__name__)
            response = error_response(500, "internal_error", "Something went wrong.")
        duration_ms = (time.perf_counter() - start) * 1000
        logger.info(
            "%s %s %s %.1fms", request.method, request.url.path, response.status_code, duration_ms
        )
        return response

    # Added last so it is outermost and error responses also get CORS headers.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins_list,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
    )

    app.include_router(health.router)
    app.include_router(stages.router)
    app.include_router(session.router)
    return app


app = create_app()
