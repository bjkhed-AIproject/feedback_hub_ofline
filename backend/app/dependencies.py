"""Dependencies shared by all routers."""

from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Query
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.auth.jwt import InvalidTokenError, TokenType, read_user_id
from app.database import get_db
from app.exceptions import UnauthorizedError
from app.models.user import User

__all__ = [
    "CurrentUser",
    "DbSession",
    "Pagination",
    "PaginationParams",
    "get_current_user",
    "get_db",
    "oauth2_scheme",
]

DbSession = Annotated[Session, Depends(get_db)]

# Answers 401 by itself when the Authorization header is missing.
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login")


def get_current_user(token: Annotated[str, Depends(oauth2_scheme)], db: DbSession) -> User:
    """Return the active user the access token belongs to, or raise UnauthorizedError."""
    try:
        user = db.get(User, read_user_id(token, TokenType.ACCESS))
    except InvalidTokenError:
        user = None
    if user is None or not user.is_active:
        raise UnauthorizedError("Invalid or expired token")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


@dataclass(frozen=True)
class PaginationParams:
    """The `page` and `per_page` query parameters of list endpoints."""

    # The upper bound keeps the SQL offset within range.
    page: Annotated[int, Query(ge=1, le=1_000_000)] = 1
    per_page: Annotated[int, Query(ge=1, le=100)] = 20

    @property
    def offset(self) -> int:
        """Number of rows to skip."""
        return (self.page - 1) * self.per_page


Pagination = Annotated[PaginationParams, Depends()]
