"""Application settings, read from the environment or an optional `.env` file."""

from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_BACKEND_DIR = Path(__file__).resolve().parents[1]

_LOCALHOST_NAMES = frozenset({"localhost", "127.0.0.1", "::1"})

# Values printed in this repository. Anyone can read them, so they never protect logins.
_PUBLISHED_SECRETS = frozenset(
    {
        "insecure-development-only-key-change-in-production",
        "your-secret-key",
        "your-secret-key-change-in-production",
    }
)


class Settings(BaseSettings):
    """Typed settings. Only DATABASE_URL and SECRET_KEY are required.

    Empty environment variables count as unset, so `OPENAI_API_KEY=""` means
    "not configured" and an empty SECRET_KEY is rejected at startup.
    """

    model_config = SettingsConfigDict(
        # Project root first; backend/.env wins if both exist. Both are optional.
        env_file=(_BACKEND_DIR.parent / ".env", _BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        env_ignore_empty=True,
        str_strip_whitespace=True,
        extra="ignore",
        hide_input_in_errors=True,
    )

    APP_NAME: str = "FeedbackHub"
    # "development" allows the published dev SECRET_KEY. Anything else is production.
    ENVIRONMENT: Literal["development", "production"] = "production"
    LOG_LEVEL: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"

    DATABASE_URL: str = Field(min_length=1, repr=False)

    SECRET_KEY: str = Field(min_length=1, repr=False)
    ALGORITHM: Literal["HS256"] = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = Field(default=30, gt=0)
    REFRESH_TOKEN_EXPIRE_DAYS: int = Field(default=7, gt=0)

    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = Field(default="", repr=False)

    OPENAI_API_KEY: str = Field(default="", repr=False)
    OPENAI_MODEL: str = ""

    FRONTEND_URL: str = "http://localhost:3000"

    RATE_LIMIT_ENABLED: bool = True

    @field_validator("FRONTEND_URL")
    @classmethod
    def _check_frontend_url(cls, value: str) -> str:
        """Require an absolute http(s) URL and drop any trailing slash."""
        parts = urlsplit(value)
        if parts.scheme not in ("http", "https") or not parts.netloc:
            raise ValueError("FRONTEND_URL must be an absolute http(s) URL")
        return value.rstrip("/")

    @model_validator(mode="after")
    def _check_secret_key(self) -> "Settings":
        """Refuse a short or published SECRET_KEY, which would let anyone forge logins."""
        if self.ENVIRONMENT == "development":
            return self
        if len(self.SECRET_KEY) < 32 or self.SECRET_KEY in _PUBLISHED_SECRETS:
            raise ValueError(
                "SECRET_KEY must be your own random value of at least 32 characters, "
                'for example from: python -c "import secrets; print(secrets.token_hex(32))"'
            )
        return self

    @property
    def cors_origins(self) -> list[str]:
        """Origins allowed to call the API from a browser."""
        parts = urlsplit(self.FRONTEND_URL)
        return [f"{parts.scheme}://{parts.netloc}".lower()]

    @property
    def google_configured(self) -> bool:
        """Whether Google login can be offered.

        Google accepts a redirect URI only on HTTPS or on localhost, so an app
        served at a plain-HTTP network address such as http://192.168.1.2 cannot
        use it, even with credentials set.
        """
        parts = urlsplit(self.FRONTEND_URL)
        redirect_allowed = parts.scheme == "https" or parts.hostname in _LOCALHOST_NAMES
        return bool(self.GOOGLE_CLIENT_ID and self.GOOGLE_CLIENT_SECRET and redirect_allowed)

    @property
    def openai_configured(self) -> bool:
        """Whether sentiment analysis can run."""
        return bool(self.OPENAI_API_KEY and self.OPENAI_MODEL)


# Required values come from the environment, which mypy cannot see.
settings = Settings()  # type: ignore[call-arg]
