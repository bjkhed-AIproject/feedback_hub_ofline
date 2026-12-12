from collections.abc import Callable

from fastapi.testclient import TestClient

from app.models import User


def test_health(raw_client: TestClient) -> None:
    assert raw_client.get("/health").status_code == 200


def test_fixtures_create_users(user: User, as_user: Callable[[User], dict[str, str]]) -> None:
    assert as_user(user) == {"X-Test-User": str(user.id)}
