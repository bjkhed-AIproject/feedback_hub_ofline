"""Tests for the authentication module. Google is always mocked."""

import threading
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import parse_qs, urlsplit

import httpx
import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import google, passwords
from app.auth.jwt import (
    create_access_token,
    create_google_state,
    create_refresh_token,
    hash_token,
)
from app.auth.passwords import hash_password, verify_password
from app.config import settings
from app.database import SessionLocal
from app.models import RefreshToken, User
from app.rate_limit import limiter
from app.schemas.auth import RegisterRequest
from app.services import auth_service

API = "/api/v1/auth"
EMAIL = "owner@example.com"
PASSWORD = "correct horse"
OTHER_SECRET = "another-secret-key-that-is-long-enough"

MakeUser = Callable[..., User]


@pytest.fixture(autouse=True)
def _fast_bcrypt(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(passwords, "_ROUNDS", 4)


@pytest.fixture
def password_user(make_user: MakeUser) -> User:
    return make_user(EMAIL, hashed_password=hash_password(PASSWORD))


def login(client: TestClient, username: str = EMAIL, password: str = PASSWORD) -> httpx.Response:
    return client.post(f"{API}/login", data={"username": username, "password": password})


def login_tokens(client: TestClient, username: str = EMAIL) -> dict[str, str]:
    response = login(client, username)
    assert response.status_code == 200, response.text
    return response.json()


def refresh(client: TestClient, token: str) -> httpx.Response:
    return client.post(f"{API}/refresh", json={"refresh_token": token})


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def signed(secret: str | None = None, **claims: Any) -> str:
    """Sign a token by hand. A claim given as None is left out."""
    payload = {
        "sub": "1",
        "type": "access",
        "exp": datetime.now(UTC) + timedelta(minutes=5),
        **claims,
    }
    payload = {key: value for key, value in payload.items() if value is not None}
    return jwt.encode(payload, secret or settings.SECRET_KEY, algorithm="HS256")


def assert_error(response: httpx.Response, status: int, code: str) -> None:
    assert response.status_code == status, response.text
    assert set(response.json()) == {"detail", "code"}
    assert response.json()["code"] == code


# ---------- Register ----------


def register_body(**changes: Any) -> dict[str, Any]:
    return {"email": EMAIL, "password": PASSWORD, "full_name": "Owner", **changes}


def test_register_returns_contract_user_and_hashes_password(
    raw_client: TestClient, db: Session
) -> None:
    response = raw_client.post(
        f"{API}/register", json=register_body(email="Owner@Example.COM", full_name="  Ann  ")
    )
    assert response.status_code == 201
    body = response.json()
    assert set(body) == {"id", "email", "full_name", "avatar_url", "is_verified", "created_at"}
    assert (body["email"], body["full_name"], body["is_verified"]) == (EMAIL, "Ann", False)

    user = db.scalars(select(User)).one()
    assert user.hashed_password is not None and PASSWORD not in user.hashed_password
    assert verify_password(PASSWORD, user.hashed_password)
    assert login(raw_client).status_code == 200


def test_register_duplicate_email_ignores_case(raw_client: TestClient, password_user: User) -> None:
    response = raw_client.post(f"{API}/register", json=register_body(email="OWNER@example.com"))
    assert_error(response, 409, "EMAIL_TAKEN")


def test_concurrent_registration_creates_one_account(
    raw_client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Hold both requests after the "is it taken" check, so the constraint decides.
    barrier = threading.Barrier(2, timeout=10)

    def synchronized_hash(password: str) -> str:
        barrier.wait()
        return hash_password(password)

    monkeypatch.setattr(auth_service, "hash_password", synchronized_hash)
    with ThreadPoolExecutor(2) as pool:
        futures = [
            pool.submit(raw_client.post, f"{API}/register", json=register_body()) for _ in range(2)
        ]
    assert sorted(future.result().status_code for future in futures) == [201, 409]
    assert db.scalar(select(func.count()).select_from(User)) == 1


@pytest.mark.parametrize(
    "changes",
    [
        {"email": "not-an-email"},
        {"email": "a" * 250 + "@example.com"},
        {"password": "seven77"},
        {"password": "a" * 73},
        {"password": "é" * 37},  # 37 characters, 74 bytes
        {"password": None},
        {"full_name": "a" * 256},
        {"full_name": "a\x00b"},
        {"full_name": 5},
    ],
)
def test_register_rejects_invalid_input(raw_client: TestClient, changes: dict[str, Any]) -> None:
    response = raw_client.post(f"{API}/register", json=register_body(**changes))
    assert response.status_code == 422
    assert isinstance(response.json()["detail"], list)


@pytest.mark.parametrize("password", ["8 chars!", "a" * 72, "é" * 36, "with\x00null"])
def test_password_boundaries_work_for_register_and_login(
    raw_client: TestClient, password: str
) -> None:
    response = raw_client.post(f"{API}/register", json=register_body(password=password))
    assert response.status_code == 201
    assert login(raw_client, password=password).status_code == 200
    assert login(raw_client, password=password + "x").status_code == 401


@pytest.mark.parametrize("body", [{"full_name": None}, {"full_name": "   "}, {}])
def test_register_name_is_optional(raw_client: TestClient, body: dict[str, Any]) -> None:
    data = {"email": EMAIL, "password": PASSWORD, **body}
    response = raw_client.post(f"{API}/register", json=data)
    assert response.status_code == 201
    assert response.json()["full_name"] is None


def test_register_request_hides_password_in_repr() -> None:
    assert PASSWORD not in repr(RegisterRequest.model_validate(register_body()))


# ---------- Login ----------


def test_login_returns_typed_tokens_and_stores_only_the_hash(
    raw_client: TestClient, db: Session, password_user: User
) -> None:
    tokens = login_tokens(raw_client)
    assert set(tokens) == {"access_token", "refresh_token", "token_type"}
    assert tokens["token_type"] == "bearer"

    access = jwt.decode(tokens["access_token"], settings.SECRET_KEY, algorithms=["HS256"])
    renewal = jwt.decode(tokens["refresh_token"], settings.SECRET_KEY, algorithms=["HS256"])
    assert (access["type"], renewal["type"]) == ("access", "refresh")
    assert access["exp"] - access["iat"] == pytest.approx(30 * 60, abs=1)
    assert renewal["exp"] - renewal["iat"] == pytest.approx(7 * 86400, abs=1)
    assert renewal["jti"]

    stored = db.scalars(select(RefreshToken)).one()
    assert stored.token_hash == hash_token(tokens["refresh_token"])
    assert stored.user_id == password_user.id and not stored.revoked


def test_login_normalizes_email(raw_client: TestClient, password_user: User) -> None:
    assert login(raw_client, username=" OWNER@Example.com ").status_code == 200


def test_login_failures_are_identical(
    raw_client: TestClient, make_user: MakeUser, password_user: User
) -> None:
    make_user("google@example.com", google_id="g-1")
    make_user("off@example.com", hashed_password=hash_password(PASSWORD), is_active=False)
    responses = [
        login(raw_client, password="wrong password"),
        login(raw_client, password="a" * 5000),
        login(raw_client, username="nobody@example.com"),
        login(raw_client, username="not an email"),
        login(raw_client, username="nul\x00@example.com"),
        login(raw_client, username="google@example.com"),
        login(raw_client, username="off@example.com"),
    ]
    for response in responses:
        assert_error(response, 401, "INVALID_CREDENTIALS")
        assert response.headers["WWW-Authenticate"] == "Bearer"
    assert len({response.text for response in responses}) == 1


@pytest.mark.parametrize(
    ("username", "password"),
    [
        (EMAIL, "wrong password"),
        (EMAIL, "a" * 100),
        ("nobody@example.com", PASSWORD),
        ("not an email", PASSWORD),
        ("google@example.com", PASSWORD),
    ],
)
def test_login_failures_all_cost_one_hash(
    raw_client: TestClient,
    make_user: MakeUser,
    password_user: User,
    monkeypatch: pytest.MonkeyPatch,
    username: str,
    password: str,
) -> None:
    make_user("google@example.com", google_id="g-1")
    calls: list[bytes] = []
    real = passwords.bcrypt.checkpw

    def counting(candidate: bytes, hashed: bytes) -> bool:
        calls.append(hashed)
        return real(candidate, hashed)

    monkeypatch.setattr(passwords.bcrypt, "checkpw", counting)
    assert login(raw_client, username, password).status_code == 401
    assert len(calls) == 1


def test_dummy_hash_has_production_cost() -> None:
    assert passwords._DUMMY_HASH.startswith("$2b$12$")


def test_login_fails_if_password_is_removed_meanwhile(
    raw_client: TestClient, db: Session, password_user: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    def verify_then_unset(password: str, hashed: str | None) -> bool:
        result = verify_password(password, hashed)
        password_user.hashed_password = None
        db.commit()
        return result

    monkeypatch.setattr(auth_service, "verify_password", verify_then_unset)
    assert_error(login(raw_client), 401, "INVALID_CREDENTIALS")
    assert db.scalar(select(func.count()).select_from(RefreshToken)) == 0


# ---------- Access tokens and profile ----------


def test_me_returns_current_user(raw_client: TestClient, password_user: User) -> None:
    tokens = login_tokens(raw_client)
    response = raw_client.get(f"{API}/me", headers=bearer(tokens["access_token"]))
    assert response.status_code == 200
    assert response.json()["email"] == EMAIL
    assert "hashed_password" not in response.json()


def test_me_rejects_bad_tokens(raw_client: TestClient, user: User) -> None:
    refresh_token, _ = create_refresh_token(user.id)
    bad = [
        "garbage",
        refresh_token,
        create_google_state(),
        signed(sub="999"),
        signed(sub="abc"),
        signed(sub=None),
        signed(type=None),
        signed(exp=None),
        signed(exp=datetime.now(UTC) - timedelta(seconds=1)),
        signed(secret=OTHER_SECRET),
        jwt.encode({"sub": "1", "type": "access", "exp": 9999999999}, "", algorithm="none"),
    ]
    assert raw_client.get(f"{API}/me", headers=bearer(signed())).status_code == 200
    for token in bad:
        assert_error(raw_client.get(f"{API}/me", headers=bearer(token)), 401, "UNAUTHORIZED")
    assert_error(raw_client.get(f"{API}/me"), 401, "UNAUTHORIZED")


def test_deactivated_user_loses_all_access(
    raw_client: TestClient, db: Session, password_user: User
) -> None:
    tokens = login_tokens(raw_client)
    password_user.is_active = False
    db.commit()
    assert raw_client.get(f"{API}/me", headers=bearer(tokens["access_token"])).status_code == 401
    assert_error(refresh(raw_client, tokens["refresh_token"]), 401, "INVALID_REFRESH_TOKEN")
    assert_error(login(raw_client), 401, "INVALID_CREDENTIALS")


def test_update_profile(raw_client: TestClient, db: Session, user: User) -> None:
    headers = bearer(create_access_token(user.id))
    response = raw_client.put(f"{API}/me", json={"full_name": " New Name "}, headers=headers)
    assert response.status_code == 200
    assert response.json()["full_name"] == "New Name"
    db.expire_all()
    assert user.full_name == "New Name"

    response = raw_client.put(
        f"{API}/me", json={"full_name": None, "email": "x@example.com"}, headers=headers
    )
    assert (response.json()["full_name"], response.json()["email"]) == (None, EMAIL)

    bodies: list[dict[str, str]] = [{}, {"full_name": "a" * 256}]
    for body in bodies:
        assert raw_client.put(f"{API}/me", json=body, headers=headers).status_code == 422
    assert raw_client.put(f"{API}/me", json={"full_name": "x"}).status_code == 401


# ---------- Refresh and logout ----------


def test_refresh_rotates(raw_client: TestClient, db: Session, password_user: User) -> None:
    old = login_tokens(raw_client)
    response = refresh(raw_client, old["refresh_token"])
    assert response.status_code == 200
    new = response.json()
    assert new["refresh_token"] != old["refresh_token"]
    assert raw_client.get(f"{API}/me", headers=bearer(new["access_token"])).status_code == 200
    assert refresh(raw_client, new["refresh_token"]).status_code == 200

    states = {row.token_hash: row.revoked for row in db.scalars(select(RefreshToken))}
    assert states[hash_token(old["refresh_token"])] is True
    assert sorted(states.values()) == [False, True, True]


def test_reuse_ends_all_sessions_but_not_later_ones(
    raw_client: TestClient, password_user: User, make_user: MakeUser
) -> None:
    make_user("other@example.com", hashed_password=hash_password(PASSWORD))
    others = login_tokens(raw_client, "other@example.com")
    stolen = login_tokens(raw_client)
    second_device = login_tokens(raw_client)
    rotated = refresh(raw_client, stolen["refresh_token"]).json()

    assert_error(refresh(raw_client, stolen["refresh_token"]), 401, "INVALID_REFRESH_TOKEN")
    # These fail only if the revocation was committed in spite of the 401.
    assert refresh(raw_client, rotated["refresh_token"]).status_code == 401
    assert refresh(raw_client, second_device["refresh_token"]).status_code == 401
    assert refresh(raw_client, others["refresh_token"]).status_code == 200

    # Replaying the old tokens again must not end the session started afterwards.
    fresh = login_tokens(raw_client)
    for old in (stolen, rotated, second_device):
        assert refresh(raw_client, old["refresh_token"]).status_code == 401
    assert refresh(raw_client, fresh["refresh_token"]).status_code == 200


def test_concurrent_refresh_succeeds_only_once(
    raw_client: TestClient, db: Session, password_user: User
) -> None:
    for _ in range(5):
        token = login_tokens(raw_client)["refresh_token"]
        barrier = threading.Barrier(4, timeout=10)

        def use(value: str = token, gate: threading.Barrier = barrier) -> int:
            gate.wait()
            return refresh(raw_client, value).status_code

        with ThreadPoolExecutor(4) as pool:
            futures = [pool.submit(use) for _ in range(4)]
        assert sorted(future.result() for future in futures) == [200, 401, 401, 401]
        # The reuse also ended the session that won the race.
        assert db.scalar(select(func.count()).select_from(RefreshToken)) == 0
        db.rollback()


def test_refresh_rejects_invalid_tokens(
    raw_client: TestClient, db: Session, password_user: User
) -> None:
    tokens = login_tokens(raw_client)
    unknown, _ = create_refresh_token(password_user.id)
    missing_user, _ = create_refresh_token(999)
    for token in ("garbage", tokens["access_token"], unknown, missing_user):
        assert_error(refresh(raw_client, token), 401, "INVALID_REFRESH_TOKEN")
    bodies: list[dict[str, str]] = [{}, {"refresh_token": ""}, {"refresh_token": "a" * 5000}]
    for body in bodies:
        assert raw_client.post(f"{API}/refresh", json=body).status_code == 422

    db.scalars(select(RefreshToken)).one().expires_at = datetime.now(UTC) - timedelta(seconds=1)
    db.commit()
    assert_error(refresh(raw_client, tokens["refresh_token"]), 401, "INVALID_REFRESH_TOKEN")


def test_login_removes_expired_tokens(
    raw_client: TestClient, db: Session, password_user: User
) -> None:
    login_tokens(raw_client)
    old = db.scalars(select(RefreshToken)).one()
    old_hash = old.token_hash
    old.expires_at = datetime.now(UTC) - timedelta(days=1)
    db.commit()
    login_tokens(raw_client)
    hashes = db.scalars(select(RefreshToken.token_hash)).all()
    assert len(hashes) == 1 and old_hash not in hashes


def test_logout_is_idempotent_and_ends_one_session(
    raw_client: TestClient, password_user: User
) -> None:
    first = login_tokens(raw_client)
    second = login_tokens(raw_client)
    for token in (first["refresh_token"], first["refresh_token"], "garbage"):
        response = raw_client.post(f"{API}/logout", json={"refresh_token": token})
        assert (response.status_code, response.content) == (204, b"")
    assert refresh(raw_client, second["refresh_token"]).status_code == 200
    assert refresh(raw_client, first["refresh_token"]).status_code == 401


def test_logout_accepts_tokens_of_missing_users(raw_client: TestClient) -> None:
    token, _ = create_refresh_token(999)
    assert raw_client.post(f"{API}/logout", json={"refresh_token": token}).status_code == 204


# ---------- Google ----------


class FakeGoogle:
    """Answers the HTTP requests that would go to Google."""

    def __init__(self) -> None:
        self.profile: dict[str, Any] = {
            "sub": "google-1",
            "email": EMAIL,
            "email_verified": True,
            "name": "Google Name",
            "picture": "https://lh3.example.com/a.png",
        }
        self.token = httpx.Response(200, json={"access_token": "google-access"})
        self.userinfo: httpx.Response | None = None
        self.error: Exception | None = None
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if self.error:
            raise self.error
        if str(request.url) == google.TOKEN_URL:
            return self.token
        assert str(request.url) == google.USERINFO_URL
        assert request.headers["Authorization"] == "Bearer google-access"
        return self.userinfo or httpx.Response(200, json=self.profile)


@pytest.fixture
def fake_google(raw_client: TestClient, monkeypatch: pytest.MonkeyPatch) -> FakeGoogle:
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "client-id")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "client-secret")
    fake = FakeGoogle()
    real_client = httpx.Client

    def make_client(**kwargs: Any) -> httpx.Client:
        assert kwargs["timeout"]
        return real_client(transport=httpx.MockTransport(fake), **kwargs)

    monkeypatch.setattr(google.httpx, "Client", make_client)
    return fake


def callback(client: TestClient, state: str | None = None) -> httpx.Response:
    body = {"code": "auth-code", "state": state or create_google_state()}
    return client.post(f"{API}/google/callback", json=body)


def test_google_not_configured(raw_client: TestClient) -> None:
    assert_error(raw_client.get(f"{API}/google"), 503, "GOOGLE_NOT_CONFIGURED")
    assert_error(callback(raw_client), 503, "GOOGLE_NOT_CONFIGURED")


def test_google_authorization_url(raw_client: TestClient, fake_google: FakeGoogle) -> None:
    body = raw_client.get(f"{API}/google").json()
    assert set(body) == {"authorization_url", "state"}
    query = parse_qs(urlsplit(body["authorization_url"]).query)
    assert query["state"] == [body["state"]]
    assert query["redirect_uri"] == ["http://localhost:3000/auth/callback"]
    assert query["client_id"] == ["client-id"]
    assert "client-secret" not in body["authorization_url"]
    claims = jwt.decode(body["state"], settings.SECRET_KEY, algorithms=["HS256"])
    assert claims["exp"] - claims["iat"] == pytest.approx(600, abs=1)
    assert raw_client.get(f"{API}/google").json()["state"] != body["state"]
    assert callback(raw_client, body["state"]).status_code == 200


def test_google_rejects_bad_state(
    raw_client: TestClient, fake_google: FakeGoogle, user: User
) -> None:
    past = datetime.now(UTC) - timedelta(seconds=1)
    for state in (
        "garbage",
        create_access_token(user.id),
        signed(type="google_state", exp=past),
        signed(type="google_state", secret=OTHER_SECRET),
    ):
        assert_error(callback(raw_client, state), 400, "INVALID_STATE")
    assert fake_google.requests == []


def test_google_creates_account(
    raw_client: TestClient, db: Session, fake_google: FakeGoogle
) -> None:
    fake_google.profile["email"] = "Owner@Example.com"
    tokens = callback(raw_client).json()
    user = db.scalars(select(User)).one()
    assert (user.email, user.google_id, user.full_name) == (EMAIL, "google-1", "Google Name")
    assert user.is_verified and user.hashed_password is None
    assert user.avatar_url == "https://lh3.example.com/a.png"
    assert raw_client.get(f"{API}/me", headers=bearer(tokens["access_token"])).status_code == 200
    assert refresh(raw_client, tokens["refresh_token"]).status_code == 200

    form = parse_qs(fake_google.requests[0].content.decode())
    assert form["code"] == ["auth-code"]
    assert form["redirect_uri"] == ["http://localhost:3000/auth/callback"]


def test_google_first_link_removes_previous_access(
    raw_client: TestClient, db: Session, fake_google: FakeGoogle, password_user: User
) -> None:
    before = login_tokens(raw_client)
    tokens = callback(raw_client).json()

    db.expire_all()
    assert db.scalars(select(User)).one().id == password_user.id
    assert password_user.hashed_password is None
    assert password_user.google_id == "google-1" and password_user.is_verified
    assert password_user.full_name == "Owner"
    assert login(raw_client).status_code == 401
    assert refresh(raw_client, before["refresh_token"]).status_code == 401
    # Nor can the old token be used to end the new session.
    assert refresh(raw_client, tokens["refresh_token"]).status_code == 200


def test_google_later_logins_match_by_id_and_keep_sessions(
    raw_client: TestClient, db: Session, fake_google: FakeGoogle, make_user: MakeUser
) -> None:
    linked = make_user(google_id="google-1", hashed_password="kept")
    someone_else = make_user("changed@example.com")
    fake_google.profile["email"] = "changed@example.com"
    first = callback(raw_client).json()
    assert callback(raw_client).status_code == 200
    assert refresh(raw_client, first["refresh_token"]).status_code == 200

    db.expire_all()
    assert (linked.email, linked.hashed_password, linked.full_name) == (EMAIL, "kept", "Owner")
    assert someone_else.google_id is None


def test_google_refuses_email_linked_to_another_google_account(
    raw_client: TestClient, db: Session, fake_google: FakeGoogle, make_user: MakeUser
) -> None:
    user = make_user(google_id="google-other")
    assert_error(callback(raw_client), 409, "GOOGLE_ACCOUNT_MISMATCH")
    db.expire_all()
    assert user.google_id == "google-other"


@pytest.mark.parametrize(
    ("changes", "status", "code"),
    [
        ({"email_verified": False}, 400, "GOOGLE_EMAIL_NOT_VERIFIED"),
        ({"email_verified": ...}, 400, "GOOGLE_EMAIL_NOT_VERIFIED"),
        ({"email_verified": "true"}, 503, "GOOGLE_UNAVAILABLE"),
    ],
)
def test_google_requires_verified_email(
    raw_client: TestClient,
    db: Session,
    fake_google: FakeGoogle,
    password_user: User,
    changes: dict[str, Any],
    status: int,
    code: str,
) -> None:
    merged = {**fake_google.profile, **changes}
    fake_google.profile = {key: value for key, value in merged.items() if value is not ...}
    assert_error(callback(raw_client), status, code)
    db.expire_all()
    assert password_user.google_id is None and password_user.hashed_password is not None


@pytest.mark.parametrize("google_id", [None, "google-1"])
def test_google_refuses_deactivated_user(
    raw_client: TestClient,
    db: Session,
    fake_google: FakeGoogle,
    make_user: MakeUser,
    google_id: str | None,
) -> None:
    user = make_user(is_active=False, google_id=google_id)
    assert_error(callback(raw_client), 401, "ACCOUNT_DISABLED")
    db.expire_all()
    assert user.google_id == google_id


def test_google_tolerates_odd_optional_fields(
    raw_client: TestClient, db: Session, fake_google: FakeGoogle
) -> None:
    fake_google.profile.update(name="n\x00" * 400, picture="https://x/" + "a" * 3000)
    assert callback(raw_client).status_code == 200
    user = db.scalars(select(User)).one()
    assert (user.full_name, user.avatar_url) == ("n" * 255, None)


@pytest.mark.parametrize(
    ("token_response", "status", "code"),
    [
        (httpx.Response(400, json={"error": "invalid_grant"}), 400, "GOOGLE_LOGIN_FAILED"),
        (httpx.Response(400, json={"error": "invalid_request"}), 503, "GOOGLE_UNAVAILABLE"),
        (httpx.Response(400, text="<html>"), 503, "GOOGLE_UNAVAILABLE"),
        (httpx.Response(401, json={"error": "invalid_client"}), 503, "GOOGLE_UNAVAILABLE"),
        (httpx.Response(500, text="SECRET"), 503, "GOOGLE_UNAVAILABLE"),
        (httpx.Response(200, text="SECRET"), 503, "GOOGLE_UNAVAILABLE"),
        (httpx.Response(200, json=["SECRET"]), 503, "GOOGLE_UNAVAILABLE"),
        (httpx.Response(200, json={"access_token": "é\n"}), 503, "GOOGLE_UNAVAILABLE"),
    ],
)
def test_google_token_errors(
    raw_client: TestClient,
    fake_google: FakeGoogle,
    token_response: httpx.Response,
    status: int,
    code: str,
) -> None:
    fake_google.token = token_response
    response = callback(raw_client)
    assert_error(response, status, code)
    assert "SECRET" not in response.text and "invalid_" not in response.text


@pytest.mark.parametrize(
    "userinfo",
    [
        httpx.Response(401, json={"error": "x"}),
        httpx.Response(200, text="not json"),
        httpx.Response(200, json={"email": EMAIL, "email_verified": True}),
        httpx.Response(200, json={"sub": "1", "email": "bad", "email_verified": True}),
    ],
)
def test_google_userinfo_errors(
    raw_client: TestClient, fake_google: FakeGoogle, userinfo: httpx.Response
) -> None:
    fake_google.userinfo = userinfo
    assert_error(callback(raw_client), 503, "GOOGLE_UNAVAILABLE")


@pytest.mark.parametrize("error", [httpx.ReadTimeout("SECRET"), httpx.ConnectError("SECRET")])
def test_google_network_errors(
    raw_client: TestClient,
    fake_google: FakeGoogle,
    error: Exception,
    caplog: pytest.LogCaptureFixture,
) -> None:
    fake_google.error = error
    assert_error(callback(raw_client), 503, "GOOGLE_UNAVAILABLE")
    assert "SECRET" not in caplog.text


def test_google_simultaneous_first_login_is_retried(
    raw_client: TestClient, db: Session, fake_google: FakeGoogle, monkeypatch: pytest.MonkeyPatch
) -> None:
    real_lock = auth_service._lock_user
    calls = 0

    def lock_then_lose_race(session: Session, condition: Any) -> User | None:
        nonlocal calls
        calls += 1
        result = real_lock(session, condition)
        if calls == 2:  # Both lookups found nothing; another request now creates the user.
            with SessionLocal() as other:
                other.add(User(email=EMAIL, google_id="google-1"))
                other.commit()
        return result

    monkeypatch.setattr(auth_service, "_lock_user", lock_then_lose_race)
    assert callback(raw_client).status_code == 200
    assert db.scalar(select(func.count()).select_from(User)) == 1


# ---------- Rate limits ----------


@pytest.mark.parametrize(
    ("path", "kwargs", "limit"),
    [
        ("login", {"data": {"username": "a@example.com", "password": "x"}}, 5),
        ("register", {"json": {"email": EMAIL, "password": PASSWORD}}, 5),
        ("refresh", {"json": {"refresh_token": "garbage"}}, 30),
        ("google/callback", {"json": {"code": "c", "state": "s"}}, 10),
    ],
)
def test_rate_limits(
    raw_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    path: str,
    kwargs: dict[str, Any],
    limit: int,
) -> None:
    limiter.reset()
    monkeypatch.setattr(limiter, "enabled", True)
    try:
        statuses = [raw_client.post(f"{API}/{path}", **kwargs).status_code for _ in range(limit)]
        assert 429 not in statuses
        response = raw_client.post(f"{API}/{path}", **kwargs)
        assert_error(response, 429, "RATE_LIMITED")
        assert response.headers["Retry-After"]
    finally:
        limiter.reset()


@pytest.mark.parametrize(
    ("frontend_url", "offered"),
    [
        ("http://localhost:3000", True),
        ("https://feedback.example.com", True),
        ("http://192.168.1.2", False),
        ("http://feedback.lan", False),
    ],
)
def test_google_is_offered_only_where_google_allows_the_redirect(
    raw_client: TestClient, monkeypatch: pytest.MonkeyPatch, frontend_url: str, offered: bool
) -> None:
    from app.config import settings

    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "id")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "secret")
    monkeypatch.setattr(settings, "FRONTEND_URL", frontend_url)
    assert raw_client.get("/api/v1/auth/providers").json() == {"google": offered}
    expected = 200 if offered else 503
    assert raw_client.get("/api/v1/auth/google").status_code == expected


def test_google_is_not_offered_without_credentials(raw_client: TestClient) -> None:
    assert raw_client.get("/api/v1/auth/providers").json() == {"google": False}
