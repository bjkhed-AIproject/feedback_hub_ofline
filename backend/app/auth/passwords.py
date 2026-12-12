"""Password hashing with bcrypt."""

import secrets

import bcrypt

_ROUNDS = 12
_MAX_BYTES = 72


def hash_password(password: str) -> str:
    """Return the bcrypt hash of a password of at most 72 UTF-8 bytes."""
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(_ROUNDS)).decode("ascii")


# Computed at import, so the first login is not slower than the others.
_DUMMY_HASH = hash_password(secrets.token_urlsafe(32))


def verify_password(password: str, hashed_password: str | None) -> bool:
    """Check a password, always spending the time of one bcrypt comparison.

    Without a hash (unknown email or Google-only account) and for passwords bcrypt
    cannot handle, it compares with a dummy hash and returns False. Response time
    therefore does not reveal whether an account exists.
    """
    candidate = password.encode("utf-8", errors="replace")
    if hashed_password is None or len(candidate) > _MAX_BYTES:
        bcrypt.checkpw(candidate[:_MAX_BYTES], _DUMMY_HASH.encode("ascii"))
        return False
    return bcrypt.checkpw(candidate, hashed_password.encode("ascii"))
