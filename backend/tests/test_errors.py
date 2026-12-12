"""Malformed input must give a clean 4xx that does not repeat what was sent."""

from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient

from app.models import User

AsUser = Callable[[User], dict[str, str]]


def _form(title: str) -> dict[str, object]:
    question = {"type": "single_choice", "label": "Q", "options": ["A", "B"]}
    return {
        "title": title,
        "description": None,
        "thank_you_message": None,
        "collect_contact": False,
        "questions": [{**question, "is_required": False}],
    }


def test_validation_error_does_not_echo_input(
    client: TestClient, user: User, as_user: AsUser
) -> None:
    secret = "do-not-repeat-me" * 50
    response = client.post("/api/v1/forms", json=_form(title=secret), headers=as_user(user))
    assert response.status_code == 422
    assert set(response.json()["detail"][0]) == {"type", "loc", "msg"}
    assert "do-not-repeat-me" not in response.text


def test_lone_surrogate_is_422(client: TestClient, user: User, as_user: AsUser) -> None:
    headers = {**as_user(user), "Content-Type": "application/json"}
    body = '{"title": "\\ud800", "questions": []}'
    assert client.post("/api/v1/forms", content=body, headers=headers).status_code == 422


@pytest.mark.parametrize("field", ["full_name", "email"])
def test_nul_character_is_a_client_error(raw_client: TestClient, field: str) -> None:
    body = {"email": "new@example.com", "password": "password123", "full_name": "New"}
    body[field] = f"a\x00{body[field]}"
    response = raw_client.post("/api/v1/auth/register", json=body)
    assert response.status_code in (400, 422)


def test_nul_character_in_login_is_a_client_error(raw_client: TestClient) -> None:
    body = {"username": "a\x00b@example.com", "password": "password123"}
    assert raw_client.post("/api/v1/auth/login", data=body).status_code in (400, 401, 422)


def test_lone_surrogate_in_registration_is_a_client_error(raw_client: TestClient) -> None:
    body = '{"email": "new@example.com", "password": "password123", "full_name": "\\ud800"}'
    headers = {"Content-Type": "application/json"}
    response = raw_client.post("/api/v1/auth/register", content=body, headers=headers)
    assert response.status_code in (400, 422)


def test_published_secret_key_is_refused_in_production() -> None:
    from pydantic import ValidationError

    from app.config import Settings

    base = {"DATABASE_URL": "postgresql://x/y", "_env_file": None}
    for secret in ("insecure-development-only-key-change-in-production", "short"):
        with pytest.raises(ValidationError, match="SECRET_KEY"):
            Settings(SECRET_KEY=secret, ENVIRONMENT="production", **base)
    dev = Settings(SECRET_KEY="short", ENVIRONMENT="development", **base)
    assert dev.ENVIRONMENT == "development"


def test_oversized_source_is_dropped() -> None:
    from app.schemas.public import ScanInput

    assert ScanInput(src="x" * 10_000).src is None
    assert ScanInput(src="token").src == "token"
