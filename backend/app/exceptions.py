"""Application errors and the handlers that turn every error into `{detail, code}`.

Services raise the classes below; routers do not need to catch them. Validation
errors (422) deliberately keep FastAPI's default shape, minus the submitted input.
"""

import logging
from collections.abc import Mapping
from http import HTTPStatus

from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import DataError
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger(__name__)

_STATUS_CODES = {
    400: "BAD_REQUEST",
    401: "UNAUTHORIZED",
    403: "FORBIDDEN",
    404: "NOT_FOUND",
    405: "METHOD_NOT_ALLOWED",
    409: "CONFLICT",
    429: "RATE_LIMITED",
    503: "SERVICE_UNAVAILABLE",
}


class AppException(Exception):
    """Base class for errors with a client-safe message."""

    def __init__(
        self,
        message: str,
        code: str = "INTERNAL_ERROR",
        status_code: int = 500,
        headers: Mapping[str, str] | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code
        self.headers = headers


class BadRequestError(AppException):
    """400: the request is well formed but breaks a business rule."""

    def __init__(self, message: str, code: str = "BAD_REQUEST") -> None:
        super().__init__(message, code, 400)


class UnauthorizedError(AppException):
    """401: missing, invalid or expired credentials."""

    def __init__(self, message: str = "Not authenticated", code: str = "UNAUTHORIZED") -> None:
        super().__init__(message, code, 401, {"WWW-Authenticate": "Bearer"})


class NotFoundError(AppException):
    """404: the resource is missing or belongs to another user.

    Takes the resource name: `NotFoundError("Form")` gives "Form not found".
    """

    def __init__(self, resource: str, code: str = "NOT_FOUND") -> None:
        super().__init__(f"{resource} not found", code, 404)


class ConflictError(AppException):
    """409: the request conflicts with the current state."""

    def __init__(self, message: str, code: str = "CONFLICT") -> None:
        super().__init__(message, code, 409)


class ServiceUnavailableError(AppException):
    """503: an optional integration is not configured or not reachable."""

    def __init__(self, message: str, code: str = "SERVICE_UNAVAILABLE") -> None:
        super().__init__(message, code, 503)


def error_response(
    status_code: int, detail: str, code: str, headers: Mapping[str, str] | None = None
) -> JSONResponse:
    """Build the error body shared by every handler."""
    return JSONResponse({"detail": detail, "code": code}, status_code, headers)


def _encodable(value: object) -> object:
    """Replace characters that cannot be sent as UTF-8, such as lone surrogates."""
    return value.encode("utf-8", "replace").decode() if isinstance(value, str) else value


def register_exception_handlers(app: FastAPI) -> None:
    """Attach the handlers for application, HTTP and unexpected errors."""

    @app.exception_handler(AppException)
    async def handle_app_exception(_: Request, exc: AppException) -> Response:
        return error_response(exc.status_code, exc.message, exc.code, exc.headers)

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_exception(_: Request, exc: StarletteHTTPException) -> Response:
        if exc.status_code < 200 or exc.status_code in (204, 205, 304):
            return Response(status_code=exc.status_code, headers=exc.headers)
        if isinstance(exc.detail, str):
            detail = exc.detail
        else:
            detail = HTTPStatus(exc.status_code).phrase
        code = _STATUS_CODES.get(exc.status_code, "HTTP_ERROR")
        return error_response(exc.status_code, detail, code, exc.headers)

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(_: Request, exc: RequestValidationError) -> Response:
        # Leave out `input` and `ctx`: they echo what was sent, including passwords.
        errors = [
            {
                "type": error["type"],
                "loc": [_encodable(part) for part in error["loc"]],
                "msg": _encodable(error["msg"]),
            }
            for error in exc.errors()
        ]
        return JSONResponse({"detail": errors}, 422)

    @app.exception_handler(DataError)
    async def handle_data_error(_: Request, exc: DataError) -> Response:
        # A value passed validation but PostgreSQL cannot store it, such as a NUL in JSON.
        logger.warning("Database rejected a value: %s", type(exc.orig).__name__)
        return error_response(400, "The request contains an invalid value", "BAD_REQUEST")

    @app.exception_handler(ValueError)
    async def handle_value_error(_: Request, exc: ValueError) -> Response:
        # psycopg2 raises a plain ValueError for NUL characters in text, and a
        # UnicodeEncodeError for lone surrogates.
        if isinstance(exc, UnicodeEncodeError) or "NUL (0x00)" in str(exc):
            return error_response(400, "The request contains an invalid character", "BAD_REQUEST")
        raise exc

    @app.exception_handler(Exception)
    async def handle_unexpected_exception(_: Request, exc: Exception) -> Response:
        # The server logs the traceback; the client must not see any of it.
        logger.error("Unhandled %s", type(exc).__name__)
        return error_response(500, "Internal server error", "INTERNAL_ERROR")
