"""Shared fixtures. Tests run on a real PostgreSQL database that is wiped after each test."""

import os
from collections.abc import Callable, Iterator

from sqlalchemy.engine import make_url

TEST_DATABASE_URL = os.environ.get(
    "TEST_DATABASE_URL", "postgresql://feedbackhub:feedbackhub@localhost:5432/feedbackhub_test"
)
_db_name = make_url(TEST_DATABASE_URL).database or ""
if "test" not in _db_name and not _db_name.startswith("fbhub_"):
    raise RuntimeError(f"Refusing to wipe non-test database {_db_name!r}")

# Must be set before anything from app is imported. Empty means not configured,
# so tests can never reach the real OpenAI or Google services.
os.environ.update(
    DATABASE_URL=TEST_DATABASE_URL,
    SECRET_KEY="test-secret-key-that-is-long-enough-for-hs256",
    RATE_LIMIT_ENABLED="false",
    FRONTEND_URL="http://localhost:3000",
    OPENAI_API_KEY="",
    OPENAI_MODEL="",
    GOOGLE_CLIENT_ID="",
    GOOGLE_CLIENT_SECRET="",
)

import pytest  # noqa: E402
from fastapi import Request  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.database import Base, SessionLocal, engine  # noqa: E402
from app.dependencies import get_current_user  # noqa: E402
from app.exceptions import UnauthorizedError  # noqa: E402
from app.main import app  # noqa: E402
from app.models import User  # noqa: E402

TEST_USER_HEADER = "X-Test-User"


@pytest.fixture(scope="session", autouse=True)
def _schema() -> Iterator[None]:
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    yield
    engine.dispose()


@pytest.fixture(autouse=True)
def _clean_tables() -> Iterator[None]:
    yield
    tables = ", ".join(table.name for table in Base.metadata.sorted_tables)
    with engine.begin() as connection:
        connection.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))


@pytest.fixture
def db() -> Iterator[Session]:
    """A session separate from the app's: commit to share data, expire_all() to reload it."""
    with SessionLocal() as session:
        yield session


@pytest.fixture
def make_user(db: Session) -> Callable[..., User]:
    def _make(email: str = "owner@example.com", **fields: object) -> User:
        user = User(email=email, full_name="Owner", **fields)
        db.add(user)
        db.commit()
        return user

    return _make


@pytest.fixture
def user(make_user: Callable[..., User]) -> User:
    return make_user()


@pytest.fixture
def other_user(make_user: Callable[..., User]) -> User:
    return make_user("other@example.com")


@pytest.fixture
def raw_client() -> Iterator[TestClient]:
    """Client using real authentication. For auth tests and 401 checks."""
    with TestClient(app) as client:
        yield client


@pytest.fixture
def client() -> Iterator[TestClient]:
    """Client whose user is chosen with headers=as_user(user), bypassing JWT."""

    def _user_from_header(request: Request) -> User:
        user_id = request.headers.get(TEST_USER_HEADER)
        with SessionLocal() as session:
            found = session.get(User, int(user_id)) if user_id else None
        if found is None:
            raise UnauthorizedError("Not authenticated")
        return found

    app.dependency_overrides[get_current_user] = _user_from_header
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.pop(get_current_user, None)


@pytest.fixture
def as_user() -> Callable[[User], dict[str, str]]:
    return lambda user: {TEST_USER_HEADER: str(user.id)}
