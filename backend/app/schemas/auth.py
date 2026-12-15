"""Request and response schemas of the authentication module."""

from datetime import datetime
from typing import Annotated

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    EmailStr,
    Field,
    SecretStr,
)

PASSWORD_MIN_CHARS = 8
PASSWORD_MAX_BYTES = 72


def _normalize_email(value: str) -> str:
    """Lowercase an email. Runs before the length check, because it can add characters."""
    return value.lower()


def _clean_name(value: object) -> object:
    """Trim a name and turn a blank one into None."""
    if isinstance(value, str):
        return value.strip() or None
    return value


def _reject_nul(value: str | None) -> str | None:
    if value is not None and "\x00" in value:
        raise ValueError("Must not contain null characters")
    return value


def _check_password(value: SecretStr) -> SecretStr:
    """Enforce our minimum in characters and bcrypt's maximum in bytes."""
    password = value.get_secret_value()
    if len(password) < PASSWORD_MIN_CHARS:
        raise ValueError(f"Password must be at least {PASSWORD_MIN_CHARS} characters long")
    if len(password.encode("utf-8")) > PASSWORD_MAX_BYTES:
        raise ValueError(f"Password must be at most {PASSWORD_MAX_BYTES} bytes long")
    return value


NormalizedEmail = Annotated[EmailStr, AfterValidator(_normalize_email), Field(max_length=255)]
FullName = Annotated[
    Annotated[str, Field(max_length=255)] | None,
    BeforeValidator(_clean_name),
    AfterValidator(_reject_nul),
]
NewPassword = Annotated[SecretStr, AfterValidator(_check_password)]
# Far longer than any value we or Google issue.
OpaqueValue = Annotated[str, Field(min_length=1, max_length=4096)]


class RegisterRequest(BaseModel):
    """Body of POST /auth/register."""

    email: NormalizedEmail
    password: NewPassword
    full_name: FullName = None


class LoginEmail(BaseModel):
    """Normalizes the login email exactly as registration does."""

    email: NormalizedEmail


class ProfileUpdate(BaseModel):
    """Body of PUT /auth/me. full_name is required, but may be null to clear it."""

    full_name: FullName


class RefreshRequest(BaseModel):
    """Body of POST /auth/refresh and /auth/logout."""

    refresh_token: OpaqueValue


class GoogleCallbackRequest(BaseModel):
    """Body of POST /auth/google/callback."""

    code: OpaqueValue
    state: OpaqueValue


class Token(BaseModel):
    """An access and refresh token pair."""

    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class AuthProviders(BaseModel):
    """Sign-in methods the login page should offer besides email and password."""

    google: bool


class GoogleAuthorization(BaseModel):
    """Where to send the browser for Google login, and the state to compare afterwards."""

    authorization_url: str
    state: str


class UserResponse(BaseModel):
    """Public view of a user. Never includes the password hash or Google id."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    full_name: str | None
    avatar_url: str | None
    is_verified: bool
    created_at: datetime
