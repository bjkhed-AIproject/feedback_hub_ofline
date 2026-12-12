"""Accounts, sessions and Google sign-in.

Everything that issues or revokes refresh tokens first locks the user's row. This
makes rotation atomic, and no token can be issued in the middle of a revocation.
"""

import logging
from datetime import UTC, datetime

from pydantic import ValidationError
from sqlalchemy import ColumnElement, delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import google
from app.auth.google import GoogleProfile
from app.auth.jwt import (
    InvalidTokenError,
    TokenType,
    create_access_token,
    create_google_state,
    create_refresh_token,
    hash_token,
    read_user_id,
    verify_google_state,
)
from app.auth.passwords import hash_password, verify_password
from app.exceptions import BadRequestError, ConflictError, UnauthorizedError
from app.models.refresh_token import RefreshToken
from app.models.user import User
from app.schemas.auth import GoogleAuthorization, LoginEmail, RegisterRequest, Token

logger = logging.getLogger(__name__)


def register(db: Session, data: RegisterRequest) -> User:
    """Create an account, or raise ConflictError if the email is taken."""
    taken = ConflictError("An account with this email already exists", "EMAIL_TAKEN")
    if db.scalar(select(User.id).where(User.email == data.email)) is not None:
        raise taken
    user = User(
        email=data.email,
        hashed_password=hash_password(data.password.get_secret_value()),
        full_name=data.full_name,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        # Another request registered the email after the check above.
        db.rollback()
        raise taken from None
    return user


def login(db: Session, username: str, password: str) -> Token:
    """Return tokens for an email and password.

    Every failure gives the same error after the same amount of work, so it does not
    reveal whether the email exists, uses Google or is deactivated.
    """
    failure = UnauthorizedError("Incorrect email or password", "INVALID_CREDENTIALS")
    try:
        email = LoginEmail(email=username).email
    except ValidationError:
        email = None
    row = None
    if email is not None:
        row = db.execute(select(User.id, User.hashed_password).where(User.email == email)).first()

    verified_hash = row.hashed_password if row else None
    if not verify_password(password, verified_hash) or row is None:
        raise failure

    # The account may have changed during the slow check, e.g. by linking Google.
    user = _lock_user(db, User.id == row.id)
    if user is None or not user.is_active or user.hashed_password != verified_hash:
        raise failure
    return _issue_tokens(db, user)


def refresh(db: Session, refresh_token: str) -> Token:
    """Exchange a refresh token for a new pair. Each token works only once.

    A second use means that the token was copied, so it ends all of the user's sessions.
    """
    failure = UnauthorizedError("Invalid or expired refresh token", "INVALID_REFRESH_TOKEN")
    try:
        user_id = read_user_id(refresh_token, TokenType.REFRESH)
    except InvalidTokenError:
        raise failure from None

    user = _lock_user(db, User.id == user_id)
    if user is None:
        raise failure
    stored = _find_token(db, user, refresh_token)
    if stored is None:
        raise failure
    if stored.revoked:
        _end_all_sessions(db, user)
        # Commit before raising, or the revocation is rolled back with the request.
        db.commit()
        logger.warning("Refresh token reuse detected for user %d", user_id)
        raise failure
    if not user.is_active or stored.expires_at <= datetime.now(UTC):
        raise failure

    stored.revoked = True
    return _issue_tokens(db, user)


def logout(db: Session, refresh_token: str) -> None:
    """Revoke a refresh token. Does nothing if it is invalid or already revoked."""
    try:
        user_id = read_user_id(refresh_token, TokenType.REFRESH)
    except InvalidTokenError:
        return
    user = _lock_user(db, User.id == user_id)
    stored = _find_token(db, user, refresh_token) if user else None
    if stored is not None:
        stored.revoked = True
        db.commit()


def update_profile(db: Session, user: User, full_name: str | None) -> User:
    """Change the user's name."""
    user.full_name = full_name
    db.commit()
    return user


def start_google_login() -> GoogleAuthorization:
    """Return the Google login URL and the signed state it contains."""
    google.ensure_configured()
    state = create_google_state()
    return GoogleAuthorization(authorization_url=google.build_authorization_url(state), state=state)


def finish_google_login(db: Session, code: str, state: str) -> Token:
    """Return tokens for the Google user that the code belongs to."""
    google.ensure_configured()
    try:
        verify_google_state(state)
    except InvalidTokenError:
        raise BadRequestError(
            "The login request is invalid or has expired. Please try again.", "INVALID_STATE"
        ) from None

    # No query has run yet, so no database connection is held while Google answers.
    profile = google.fetch_profile(code)
    if not profile.email_verified:
        raise BadRequestError(
            "Your Google email address is not verified", "GOOGLE_EMAIL_NOT_VERIFIED"
        )

    try:
        return _login_google_user(db, profile)
    except IntegrityError:
        # The account was created or linked by a simultaneous request: now it is found.
        db.rollback()
        return _login_google_user(db, profile)


def _login_google_user(db: Session, profile: GoogleProfile) -> Token:
    """Find, link or create the account of a verified Google user and log in."""
    # The Google id comes first: it is permanent, while the email can change.
    user = _lock_user(db, User.google_id == profile.sub)
    if user is None:
        user = _lock_user(db, User.email == profile.email)
        if user is None:
            user = User(email=profile.email, google_id=profile.sub, is_verified=True)
            db.add(user)
            db.flush()
        elif user.google_id is not None:
            raise ConflictError(
                "This email is already linked to another Google account", "GOOGLE_ACCOUNT_MISMATCH"
            )
        elif user.is_active:
            # Whoever registered this email never proved they own it. Remove their access.
            user.google_id = profile.sub
            user.is_verified = True
            user.hashed_password = None
            _end_all_sessions(db, user)

    if not user.is_active:
        raise UnauthorizedError("This account is disabled", "ACCOUNT_DISABLED")

    # Never replace a name the user chose. Only Google sets the avatar, so keep it current.
    user.full_name = user.full_name or profile.name
    user.avatar_url = profile.picture or user.avatar_url
    return _issue_tokens(db, user)


def _lock_user(db: Session, condition: ColumnElement[bool]) -> User | None:
    """Load a user and lock the row until the transaction ends.

    key_share keeps the lock from blocking inserts that reference the user, such as
    creating a form.
    """
    return db.scalar(
        select(User)
        .where(condition)
        .with_for_update(key_share=True)
        .execution_options(populate_existing=True)
    )


def _find_token(db: Session, user: User, refresh_token: str) -> RefreshToken | None:
    return db.scalar(
        select(RefreshToken).where(
            RefreshToken.token_hash == hash_token(refresh_token), RefreshToken.user_id == user.id
        )
    )


def _issue_tokens(db: Session, user: User) -> Token:
    """Create a token pair for a locked user and commit the transaction."""
    # Expired tokens are rejected by their signature already, so their rows are useless.
    db.execute(
        delete(RefreshToken).where(
            RefreshToken.user_id == user.id, RefreshToken.expires_at <= datetime.now(UTC)
        )
    )
    access_token = create_access_token(user.id)
    refresh_token, expires_at = create_refresh_token(user.id)
    db.add(
        RefreshToken(user_id=user.id, token_hash=hash_token(refresh_token), expires_at=expires_at)
    )
    db.commit()
    return Token(access_token=access_token, refresh_token=refresh_token)


def _end_all_sessions(db: Session, user: User) -> None:
    """Revoke all refresh tokens of a locked user by deleting them.

    A deleted token is refused like an unknown one. If the rows were only marked as
    revoked, every stale device (or the thief) that sends its old token later would
    count as a new reuse, and end the session the user has started since.
    """
    db.execute(delete(RefreshToken).where(RefreshToken.user_id == user.id))
