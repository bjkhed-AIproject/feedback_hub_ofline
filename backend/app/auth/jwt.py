"""Signed tokens: access, refresh and Google OAuth state.

Every token carries a `type` claim that is checked when decoding, so one kind can
never be used in place of another.
"""

import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from enum import StrEnum

import jwt
from jwt import InvalidTokenError

from app.config import settings

__all__ = [
    "InvalidTokenError",
    "TokenType",
    "create_access_token",
    "create_google_state",
    "create_refresh_token",
    "hash_token",
    "read_user_id",
    "verify_google_state",
]

GOOGLE_STATE_LIFETIME = timedelta(minutes=10)


class TokenType(StrEnum):
    """Values of the `type` claim."""

    ACCESS = "access"
    REFRESH = "refresh"
    GOOGLE_STATE = "google_state"


def _encode(subject: str, token_type: TokenType, expires_at: datetime) -> str:
    claims = {
        "sub": subject,
        "type": token_type.value,
        "jti": secrets.token_urlsafe(16),
        "iat": datetime.now(UTC),
        "exp": expires_at,
    }
    return jwt.encode(claims, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def _decode_subject(token: str, token_type: TokenType) -> str:
    """Return the subject of a valid token of this type, or raise InvalidTokenError."""
    claims = jwt.decode(
        token,
        settings.SECRET_KEY,
        algorithms=[settings.ALGORITHM],
        options={"require": ["sub", "type", "exp"]},
    )
    if claims["type"] != token_type.value:
        raise InvalidTokenError("Wrong token type")
    return str(claims["sub"])


def create_access_token(user_id: int) -> str:
    """Return a short-lived token for the Authorization header."""
    expires_at = datetime.now(UTC) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    return _encode(str(user_id), TokenType.ACCESS, expires_at)


def create_refresh_token(user_id: int) -> tuple[str, datetime]:
    """Return a refresh token and its expiry. Its jti makes every token unique."""
    expires_at = datetime.now(UTC) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
    return _encode(str(user_id), TokenType.REFRESH, expires_at), expires_at


def read_user_id(token: str, token_type: TokenType) -> int:
    """Return the user id in a valid token of this type, or raise InvalidTokenError."""
    subject = _decode_subject(token, token_type)
    try:
        return int(subject)
    except ValueError as exc:
        raise InvalidTokenError("Invalid subject") from exc


def create_google_state() -> str:
    """Return a signed, short-lived OAuth state. Its jti makes it unguessable."""
    expires_at = datetime.now(UTC) + GOOGLE_STATE_LIFETIME
    return _encode("google", TokenType.GOOGLE_STATE, expires_at)


def verify_google_state(state: str) -> None:
    """Raise InvalidTokenError unless we issued this state in the last 10 minutes."""
    _decode_subject(state, TokenType.GOOGLE_STATE)


def hash_token(token: str) -> str:
    """Return the SHA-256 hex digest under which a refresh token is stored."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()
