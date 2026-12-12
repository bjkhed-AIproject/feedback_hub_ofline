"""Tests for the owner's view of collected responses."""

from collections.abc import Callable, Iterator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, func, select
from sqlalchemy.orm import Session

from app.database import engine
from app.models import (
    Answer,
    Form,
    FormStatus,
    QRCode,
    Question,
    QuestionType,
    Response,
    SentimentLabel,
    SentimentResult,
    SentimentStatus,
    User,
)

URL = "/api/v1"
NOON = datetime(2026, 3, 10, 12, tzinfo=UTC)
Json = dict[str, Any]
Get = Callable[..., Any]


@pytest.fixture
def headers(user: User, as_user: Callable[[User], dict[str, str]]) -> dict[str, str]:
    return as_user(user)


def make_form(db: Session, user: User) -> Form:
    form = Form(
        user_id=user.id,
        title="Cafe",
        status=FormStatus.PUBLISHED,
        questions=[
            Question(type=QuestionType.RATING, label="Food", position=0),
            Question(type=QuestionType.RATING, label="Staff", position=1),
            Question(type=QuestionType.TEXT, label="Comments", position=2),
        ],
    )
    db.add(form)
    db.commit()
    return form


@pytest.fixture
def form(db: Session, user: User) -> Form:
    return make_form(db, user)


def add_response(
    db: Session,
    form: Form,
    *ratings: int,
    text: str | None = None,
    label: SentimentLabel | None = None,
    status: SentimentStatus | None = None,
    **fields: Any,
) -> int:
    """Store a response. `ratings` answer Food and Staff, in that order."""
    answers = [
        Answer(question_id=question.id, rating_value=rating)
        for question, rating in zip(form.questions, ratings, strict=False)
    ]
    if text:
        answers.append(Answer(question_id=form.questions[2].id, text_value=text))
    status = status or (SentimentStatus.COMPLETED if label else SentimentStatus.SKIPPED)
    response = Response(
        form_id=form.id,
        answers=answers,
        sentiment=SentimentResult(status=status, label=label),
        **({"submitted_at": NOON} | fields),
    )
    db.add(response)
    db.commit()
    return response.id


def add_qr(db: Session, form: Form, label: str) -> QRCode:
    qr_code = QRCode(form_id=form.id, label=label)
    db.add(qr_code)
    db.commit()
    return qr_code


@pytest.fixture
def get(client: TestClient, headers: dict[str, str]) -> Get:
    def _get(path: str, expect: int = 200, **params: Any) -> Any:
        response = client.get(URL + path, headers=headers, params=params)
        assert response.status_code == expect, response.text
        return response.json()

    return _get


def ids(page: Json) -> list[int]:
    assert page["total"] == len(page["items"])
    return [item["id"] for item in page["items"]]


# --- Access -----------------------------------------------------------------

ENDPOINTS = [
    ("GET", "/forms/{form}/responses"),
    ("GET", "/responses/{response}"),
    ("DELETE", "/responses/{response}"),
]


@pytest.mark.parametrize(("method", "path"), ENDPOINTS)
def test_requires_login(raw_client: TestClient, method: str, path: str) -> None:
    response = raw_client.request(method, URL + path.format(form=1, response=1))
    assert response.status_code == 401
    assert response.json()["code"] == "UNAUTHORIZED"


@pytest.mark.parametrize(("method", "path"), ENDPOINTS)
def test_other_users_data_is_not_found(
    client: TestClient,
    db: Session,
    headers: dict[str, str],
    other_user: User,
    method: str,
    path: str,
) -> None:
    foreign = make_form(db, other_user)
    response_id = add_response(db, foreign, 5)
    url = URL + path.format(form=foreign.id, response=response_id)
    response = client.request(method, url, headers=headers)
    assert response.status_code == 404
    assert response.json()["code"] == "NOT_FOUND"
    assert db.scalar(select(func.count(Response.id))) == 1


@pytest.mark.parametrize("missing", [0, -1, 999, 10**30])
@pytest.mark.parametrize(("method", "path"), ENDPOINTS)
def test_missing(
    client: TestClient, headers: dict[str, str], method: str, path: str, missing: int
) -> None:
    url = URL + path.format(form=missing, response=missing)
    assert client.request(method, url, headers=headers).status_code == 404


# --- Reading ----------------------------------------------------------------


def test_response_detail(get: Get, db: Session, form: Form) -> None:
    response_id = add_response(
        db,
        form,
        4,
        text="Nice",
        label=SentimentLabel.POSITIVE,
        qr_code_id=add_qr(db, form, "Table 1").id,
        customer_name="Ana",
        customer_email="ana@example.com",
    )
    detail = get(f"/responses/{response_id}")
    assert detail == {
        "id": response_id,
        "form_id": form.id,
        "form_title": "Cafe",
        "qr_code_label": "Table 1",
        "customer_name": "Ana",
        "customer_email": "ana@example.com",
        "submitted_at": "2026-03-10T12:00:00Z",
        "answers": [
            {
                "question_id": form.questions[0].id,
                "question_label": "Food",
                "question_type": "rating",
                "rating_value": 4,
                "text_value": None,
                "selected_options": None,
            },
            {
                "question_id": form.questions[2].id,
                "question_label": "Comments",
                "question_type": "text",
                "rating_value": None,
                "text_value": "Nice",
                "selected_options": None,
            },
        ],
        "sentiment": {
            "status": "completed",
            "label": "positive",
            "score": None,
            "analyzed_at": None,
        },
    }
    assert get(f"/forms/{form.id}/responses")["items"] == [detail]


def test_deleted_qr_code_keeps_the_response(get: Get, db: Session, form: Form) -> None:
    qr_code = add_qr(db, form, "Table 1")
    response_id = add_response(db, form, 4, qr_code_id=qr_code.id)
    db.delete(qr_code)
    db.commit()
    assert get(f"/responses/{response_id}")["qr_code_label"] is None


def test_answers_follow_question_order_and_include_archived(
    get: Get, db: Session, form: Form
) -> None:
    response_id = add_response(db, form, 1, 2, text="Hi")
    food, staff, comments = form.questions
    food.position, comments.position = 5, 0
    staff.is_archived = True
    db.commit()
    detail = get(f"/responses/{response_id}")
    assert [item["question_label"] for item in detail["answers"]] == ["Comments", "Staff", "Food"]


def test_response_without_sentiment_row(get: Get, db: Session, form: Form) -> None:
    db.add(Response(form_id=form.id))
    db.commit()
    (item,) = get(f"/forms/{form.id}/responses")["items"]
    assert item["sentiment"]["status"] == "skipped"


# --- Listing ----------------------------------------------------------------


def test_newest_first_with_stable_pages(get: Get, db: Session, form: Form) -> None:
    old = add_response(db, form, 1, submitted_at=NOON - timedelta(days=1))
    same = [add_response(db, form, 1, 2, text="Hi") for _ in range(3)]
    new = add_response(db, form, 1, submitted_at=NOON + timedelta(days=1))
    expected = [new, *reversed(same), old]
    path = f"/forms/{form.id}/responses"
    assert ids(get(path)) == expected

    pages = [get(path, page=page, per_page=2) for page in (1, 2, 3, 4)]
    assert [item["id"] for page in pages for item in page["items"]] == expected
    assert {page["total"] for page in pages} == {5}
    assert (pages[1]["page"], pages[1]["per_page"]) == (2, 2)


def test_list_holds_only_this_forms_responses(
    get: Get, db: Session, user: User, form: Form
) -> None:
    add_response(db, make_form(db, user), 5)
    empty = {"items": [], "total": 0, "page": 1, "per_page": 20}
    assert get(f"/forms/{form.id}/responses") == empty


def test_filter_by_rating_without_duplicates(get: Get, db: Session, form: Form) -> None:
    both = add_response(db, form, 5, 5)
    mixed = add_response(db, form, 1, 5)
    add_response(db, form, 4, 3)
    path = f"/forms/{form.id}/responses"
    assert ids(get(path, rating=5)) == [mixed, both]
    assert ids(get(path, rating=1)) == [mixed]
    assert ids(get(path, rating=2)) == []


def test_filter_by_sentiment_uses_completed_results(get: Get, db: Session, form: Form) -> None:
    good = add_response(db, form, 5, text="Good", label=SentimentLabel.POSITIVE)
    add_response(db, form, 1, text="Bad", label=SentimentLabel.NEGATIVE)
    # Being analyzed again: the old label no longer counts.
    add_response(db, form, text="?", label=SentimentLabel.POSITIVE, status=SentimentStatus.PENDING)
    add_response(db, form, 3)
    path = f"/forms/{form.id}/responses"
    assert ids(get(path, sentiment="positive")) == [good]
    assert ids(get(path, sentiment="neutral")) == []


def test_filter_by_dates_is_inclusive_in_utc(get: Get, db: Session, form: Form) -> None:
    def at(*args: int) -> int:
        return add_response(db, form, 1, submitted_at=datetime(*args, tzinfo=UTC))

    at(2026, 3, 8, 23, 59, 59, 999999)
    first = at(2026, 3, 9)
    last = at(2026, 3, 10, 23, 59, 59, 999999)
    after = at(2026, 3, 11)
    path = f"/forms/{form.id}/responses"
    assert ids(get(path, date_from="2026-03-09", date_to="2026-03-10")) == [last, first]
    assert ids(get(path, date_from="2026-03-10", date_to="2026-03-10")) == [last]
    assert ids(get(path, date_from="2026-03-11")) == [after]
    assert get(path, date_from="0001-01-01", date_to="9999-12-31")["total"] == 4


def test_filter_by_qr_code(get: Get, db: Session, user: User, form: Form) -> None:
    foreign = make_form(db, user)
    own_code, foreign_code = add_qr(db, form, "A"), add_qr(db, foreign, "B")
    scanned = add_response(db, form, 1, qr_code_id=own_code.id)
    add_response(db, form, 1)
    add_response(db, foreign, 1, qr_code_id=foreign_code.id)
    path = f"/forms/{form.id}/responses"
    assert ids(get(path, qr_code_id=own_code.id)) == [scanned]
    assert ids(get(path, qr_code_id=foreign_code.id)) == []
    assert ids(get(path, qr_code_id=10**30)) == []


def test_filters_combine(get: Get, db: Session, form: Form) -> None:
    match = add_response(db, form, 1, 2, text="Bad", label=SentimentLabel.NEGATIVE)
    add_response(db, form, 5, text="Bad", label=SentimentLabel.NEGATIVE)
    add_response(db, form, 1)
    filters = {"sentiment": "negative", "rating": 1, "date_from": "2026-03-10"}
    assert ids(get(f"/forms/{form.id}/responses", **filters)) == [match]


def test_invalid_filters(get: Get, form: Form) -> None:
    path = f"/forms/{form.id}/responses"
    error = get(path, 400, date_from="2026-03-11", date_to="2026-03-10")
    assert error["code"] == "INVALID_DATE_RANGE"
    for params in (
        {"rating": 0},
        {"rating": 6},
        {"sentiment": "great"},
        {"date_from": "yesterday"},
        {"qr_code_id": "x"},
        {"page": 0},
        {"per_page": 101},
    ):
        get(path, 422, **params)


@contextmanager
def count_queries() -> Iterator[list[str]]:
    statements: list[str] = []

    def _record(_conn: Any, _cursor: Any, statement: str, *_: Any) -> None:
        statements.append(statement)

    event.listen(engine, "before_cursor_execute", _record)
    try:
        yield statements
    finally:
        event.remove(engine, "before_cursor_execute", _record)


def test_list_has_no_n_plus_one(get: Get, db: Session, form: Form) -> None:
    path = f"/forms/{form.id}/responses"
    add_response(db, form, 1, 2, text="Hi", qr_code_id=add_qr(db, form, "0").id)
    with count_queries() as one:
        get(path)
    for i in range(9):
        add_response(db, form, 1, 2, text="Hi", qr_code_id=add_qr(db, form, str(i + 1)).id)
    with count_queries() as ten:
        assert get(path)["total"] == 10
    assert len(ten) == len(one) > 0


# --- Deleting ---------------------------------------------------------------


def test_delete(client: TestClient, db: Session, headers: dict[str, str], form: Form) -> None:
    doomed, kept = (add_response(db, form, 1, 2, text="Hi") for _ in range(2))
    url = f"{URL}/responses/{doomed}"
    assert client.delete(url, headers=headers).status_code == 204
    assert client.get(url, headers=headers).status_code == 404
    assert client.delete(url, headers=headers).status_code == 404
    assert db.scalars(select(Response.id)).all() == [kept]
    assert set(db.scalars(select(Answer.response_id))) == {kept}
    assert db.scalars(select(SentimentResult.response_id)).all() == [kept]
