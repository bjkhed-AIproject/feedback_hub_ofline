"""Google OAuth client (authorization code flow)."""

import logging
from typing import Annotated
from urllib.parse import urlencode

import httpx
from pydantic import AfterValidator, BaseModel, Field, StrictBool, ValidationError

from app.config import settings
from app.exceptions import BadRequestError, ServiceUnavailableError
from app.schemas.auth import NormalizedEmail

logger = logging.getLogger(__name__)

AUTHORIZATION_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"

TIMEOUT_SECONDS = 10.0
_NAME_MAX = 255
_AVATAR_URL_MAX = 2048


def _clean_name(value: str | None) -> str | None:
    """Fit the name into our column. A strange name must not block the login."""
    return (value or "").replace("\x00", "").strip()[:_NAME_MAX].strip() or None


def _clean_picture(value: str | None) -> str | None:
    """Drop a picture URL that is not https or too long to store."""
    if not value or not value.startswith("https://") or "\x00" in value:
        return None
    return value if len(value) <= _AVATAR_URL_MAX else None


class GoogleProfile(BaseModel):
    """The userinfo fields we use. `sub` is Google's permanent account id."""

    sub: Annotated[str, Field(min_length=1, max_length=255)]
    email: NormalizedEmail
    email_verified: StrictBool = False
    name: Annotated[str | None, AfterValidator(_clean_name)] = None
    picture: Annotated[str | None, AfterValidator(_clean_picture)] = None


class _TokenResponse(BaseModel):
    access_token: Annotated[str, Field(min_length=1, pattern=r"^[\x21-\x7e]+$")]


def ensure_configured() -> None:
    """Raise ServiceUnavailableError if the Google credentials are not set."""
    if not settings.google_configured:
        raise ServiceUnavailableError("Google login is not configured", "GOOGLE_NOT_CONFIGURED")


def _redirect_uri() -> str:
    return f"{settings.FRONTEND_URL}/auth/callback"


def build_authorization_url(state: str) -> str:
    """Return the Google page to which the browser is sent."""
    query = urlencode(
        {
            "client_id": settings.GOOGLE_CLIENT_ID,
            "redirect_uri": _redirect_uri(),
            "response_type": "code",
            "scope": "openid email profile",
            "state": state,
            "prompt": "select_account",
        }
    )
    return f"{AUTHORIZATION_URL}?{query}"


def _unavailable() -> ServiceUnavailableError:
    return ServiceUnavailableError(
        "Google login is temporarily unavailable. Please try again later.", "GOOGLE_UNAVAILABLE"
    )


def _is_invalid_grant(response: httpx.Response) -> bool:
    """Whether Google rejected the code itself, rather than our configuration."""
    try:
        body = response.json()
    except ValueError:
        return False
    return isinstance(body, dict) and body.get("error") == "invalid_grant"


def fetch_profile(code: str) -> GoogleProfile:
    """Exchange an authorization code for the profile of the Google user.

    Raises BadRequestError if the code is invalid, expired or already used, and
    ServiceUnavailableError for every other failure. Details go to the log only,
    and never include the code, the tokens or the response body.
    """
    try:
        with httpx.Client(timeout=TIMEOUT_SECONDS) as client:
            token_response = client.post(
                TOKEN_URL,
                data={
                    "client_id": settings.GOOGLE_CLIENT_ID,
                    "client_secret": settings.GOOGLE_CLIENT_SECRET,
                    "code": code,
                    "grant_type": "authorization_code",
                    "redirect_uri": _redirect_uri(),
                },
            )
            if token_response.status_code == 400 and _is_invalid_grant(token_response):
                raise BadRequestError(
                    "Google login failed or expired. Please try again.", "GOOGLE_LOGIN_FAILED"
                )
            if token_response.status_code != 200:
                logger.error("Google token endpoint returned %d", token_response.status_code)
                raise _unavailable()
            access_token = _TokenResponse.model_validate(token_response.json()).access_token

            profile_response = client.get(
                USERINFO_URL, headers={"Authorization": f"Bearer {access_token}"}
            )
            if profile_response.status_code != 200:
                logger.error("Google userinfo endpoint returned %d", profile_response.status_code)
                raise _unavailable()
            return GoogleProfile.model_validate(profile_response.json())
    except httpx.HTTPError as exc:
        logger.warning("Google request failed: %s", type(exc).__name__)
        raise _unavailable() from None
    except ValidationError as exc:
        fields = [".".join(map(str, error["loc"])) for error in exc.errors()]
        logger.error("Unexpected Google response, invalid fields: %s", fields)
        raise _unavailable() from None
    except ValueError:
        logger.error("Google returned a response that is not JSON")
        raise _unavailable() from None
