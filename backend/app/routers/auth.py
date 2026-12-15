"""Authentication endpoints: /auth/*.

All endpoints are plain functions, so FastAPI runs the blocking work (bcrypt, the
database and Google requests) in its thread pool.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, Request, status
from fastapi.security import OAuth2PasswordRequestForm

from app.config import settings
from app.dependencies import CurrentUser, DbSession
from app.models.user import User
from app.rate_limit import AUTH_LIMIT, limiter
from app.schemas.auth import (
    AuthProviders,
    GoogleAuthorization,
    GoogleCallbackRequest,
    ProfileUpdate,
    RefreshRequest,
    RegisterRequest,
    Token,
    UserResponse,
)
from app.services import auth_service

# Higher than the login limit: one office or shop can share an IP address.
REFRESH_LIMIT = "30/minute"
GOOGLE_CALLBACK_LIMIT = "10/minute"

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit(AUTH_LIMIT)
def register(request: Request, data: RegisterRequest, db: DbSession) -> User:
    """Create an account with email and password."""
    return auth_service.register(db, data)


@router.post("/login", response_model=Token)
@limiter.limit(AUTH_LIMIT)
def login(
    request: Request, form: Annotated[OAuth2PasswordRequestForm, Depends()], db: DbSession
) -> Token:
    """Log in with form data; `username` is the email."""
    return auth_service.login(db, form.username, form.password)


@router.post("/refresh", response_model=Token)
@limiter.limit(REFRESH_LIMIT)
def refresh(request: Request, data: RefreshRequest, db: DbSession) -> Token:
    """Exchange a refresh token for a new token pair."""
    return auth_service.refresh(db, data.refresh_token)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(data: RefreshRequest, db: DbSession) -> None:
    """Revoke a refresh token."""
    auth_service.logout(db, data.refresh_token)


@router.get("/me", response_model=UserResponse)
def get_me(user: CurrentUser) -> User:
    """Return the current user."""
    return user


@router.put("/me", response_model=UserResponse)
def update_me(data: ProfileUpdate, user: CurrentUser, db: DbSession) -> User:
    """Update the current user's name."""
    return auth_service.update_profile(db, user, data.full_name)


@router.get("/providers", response_model=AuthProviders)
def get_providers() -> AuthProviders:
    """Tell the login page whether to show "Continue with Google"."""
    return AuthProviders(google=settings.google_configured)


@router.get("/google", response_model=GoogleAuthorization)
def google_login() -> GoogleAuthorization:
    """Start a Google login."""
    return auth_service.start_google_login()


@router.post("/google/callback", response_model=Token)
@limiter.limit(GOOGLE_CALLBACK_LIMIT)
def google_callback(request: Request, data: GoogleCallbackRequest, db: DbSession) -> Token:
    """Finish a Google login with the code and state that Google returned."""
    return auth_service.finish_google_login(db, data.code, data.state)
