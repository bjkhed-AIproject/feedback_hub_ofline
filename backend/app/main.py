"""FastAPI application entry point."""

import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.exceptions import register_exception_handlers
from app.rate_limit import register_rate_limiter
from app.routers import analytics, auth, forms, public, qr_codes, responses, sentiment

API_PREFIX = "/api/v1"


def configure_logging() -> None:
    """Send application logs to stderr and keep HTTP client libraries quiet."""
    logging.basicConfig(
        level=settings.LOG_LEVEL,
        format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
    )
    # At DEBUG these log request bodies, which would include customer reviews.
    for name in ("httpx", "httpcore", "openai"):
        logging.getLogger(name).setLevel(logging.WARNING)


configure_logging()

app = FastAPI(title=settings.APP_NAME, version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
    expose_headers=["Content-Disposition", "Retry-After"],
)

register_exception_handlers(app)
register_rate_limiter(app)

for module in (auth, forms, qr_codes, public, responses, sentiment, analytics):
    app.include_router(module.router, prefix=API_PREFIX)


@app.get("/health", tags=["health"])
def health() -> dict[str, str]:
    """Report that the process is up. Does not check the database."""
    return {"status": "healthy"}
