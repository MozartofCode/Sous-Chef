"""The contract's error shape (API_CONTRACT.md section 6)."""

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger("sous_chef")


class ApiError(Exception):
    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        retry_after_seconds: int | None = None,
    ) -> None:
        super().__init__(code)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.retry_after_seconds = retry_after_seconds


def error_response(
    status_code: int, code: str, message: str, retry_after_seconds: int | None = None
) -> JSONResponse:
    error: dict[str, object] = {"code": code, "message": message}
    headers = {}
    if retry_after_seconds is not None:
        error["retry_after_seconds"] = retry_after_seconds
        headers["Retry-After"] = str(retry_after_seconds)
    return JSONResponse(status_code=status_code, content={"error": error}, headers=headers)


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    async def _api_error(_: Request, exc: ApiError) -> JSONResponse:
        return error_response(exc.status_code, exc.code, exc.message, exc.retry_after_seconds)

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, __: RequestValidationError) -> JSONResponse:
        return error_response(400, "invalid_request", "The request was not valid.")

    @app.exception_handler(StarletteHTTPException)
    async def _http(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        if exc.status_code >= 500:
            return error_response(exc.status_code, "internal_error", "Something went wrong.")
        message = "Not found." if exc.status_code == 404 else "The request was not valid."
        return error_response(exc.status_code, "invalid_request", message)

    @app.exception_handler(Exception)
    async def _unhandled(_: Request, exc: Exception) -> JSONResponse:
        # Type name only: exception text could carry upstream details.
        logger.error("unhandled error: %s", type(exc).__name__)
        return error_response(500, "internal_error", "Something went wrong.")
