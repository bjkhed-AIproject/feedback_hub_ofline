"""Per-IP rate limiting.

Usage in a router (slowapi needs the parameter to be named `request`):

    @router.post("/login")
    @limiter.limit(AUTH_LIMIT)
    def login(request: Request, ...) -> Token: ...

Counters live in process memory, so each worker process counts separately. Run a
single worker, or give the limiter a shared `storage_uri`, to keep limits exact.
"""

from fastapi import FastAPI, Request, Response
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded

from app.config import settings
from app.exceptions import error_response

AUTH_LIMIT = "5/minute"
SUBMIT_LIMIT = "10/minute"
SCAN_LIMIT = "30/minute"


def get_client_ip(request: Request) -> str:
    """Return the IP address used as the rate limit key.

    X-Forwarded-For is deliberately not read here, because any client can send it.
    uvicorn handles it before the app runs: with `--proxy-headers` it replaces
    `request.client` with the forwarded address, but only when the direct peer is
    listed in `--forwarded-allow-ips` (default 127.0.0.1). Behind nginx in Docker,
    set that option to the proxy's address or network. Avoid `*` while the backend
    port can be reached without the proxy: clients could then forge the header and
    escape the limits.
    """
    return request.client.host if request.client else "unknown"


# Tests can set RATE_LIMIT_ENABLED=false, or toggle `limiter.enabled` at run time.
limiter = Limiter(key_func=get_client_ip, enabled=settings.RATE_LIMIT_ENABLED)


def register_rate_limiter(app: FastAPI) -> None:
    """Attach the limiter and its 429 handler to the app."""
    app.state.limiter = limiter

    @app.exception_handler(RateLimitExceeded)
    async def handle_rate_limit(_: Request, exc: RateLimitExceeded) -> Response:
        # The full window is an upper bound on how long the client has to wait.
        retry_after = exc.limit.limit.get_expiry() if exc.limit else 60
        return error_response(
            429,
            "Too many requests. Please try again later.",
            "RATE_LIMITED",
            {"Retry-After": str(retry_after)},
        )
