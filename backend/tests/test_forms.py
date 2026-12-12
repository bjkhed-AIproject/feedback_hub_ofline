"""Tests for the feedback form endpoints."""

from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor, TimeoutError
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, func, select
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.database import SessionLocal, engine
from app.exceptions import NotFoundError
from app.models import Answer, Form, QRCode, Question, Response, SentimentResult, User
from app.services import form_service

URL = "/api/v1/forms"
Json = dict[str, Any]

RATING: Json = {"type": "rating", "label": "Overall", "options": None, "is_required": True}
TEXT: Json = {"type": "text", "label": "Comments", "options": None, "is_required": False}
CHOICE: Json = {
    "type": "single_choice",
    "label": "Visit",
    "options": ["Lunch", "Dinner"],
    "is_required": False,
}

# Method, path and whether it takes a FormInput body, for every endpoint with an id.
FORM_ENDPOINTS = [
    ("GET", "/{id}", False),
    ("PUT", "/{id}", True),
    ("DELETE", "/{id}", False),
    ("POST", "/{id}/publish", False),
    ("POST", "/{id}/close", False),
    ("POST", "/{id}/duplicate", False),
]


def form_input(*questions: Json, **fields: Any) -> Json:
    return {
        "title": "Cafe feedback",
        "description": "Tell us",
        "thank_you_message": "Thanks",
        "collect_contact": True,
        "questions": list(questions),
    } | fields


class Api:
    """The forms API as seen by one user."""

    def __init__(self, client: TestClient, headers: dict[str, str]) -> None:
        self.client, self.headers = client, headers

    def call(self, method: str, path: str = "", expect: int = 200, **kwargs: Any) -> Any:
        response = self.client.request(method, URL + path, headers=self.headers, **kwargs)
        assert response.status_code == expect, response.text
        return response.json() if response.content else None

    def create(self, *questions: Json, **fields: Any) -> Json:
        return self.call("POST", expect=201, json=form_input(*questions, **fields))

    def put(self, form: Json, *questions: Json, expect: int = 200, **fields: Any) -> Json:
        return self.call("PUT", f"/{form['id']}", expect, json=form_input(*questions, **fields))


@pytest.fixture
def api(client: TestClient, user: User, as_user: Callable[[User], dict[str, str]]) -> Api:
    return Api(client, as_user(user))


@pytest.fixture
def other_api(
    client: TestClient, other_user: User, as_user: Callable[[User], dict[str, str]]
) -> Api:
    return Api(client, as_user(other_user))


def add_response(db: Session, form: Json, *answers: Json) -> None:
    db.add(Response(form_id=form["id"], answers=[Answer(**answer) for answer in answers]))
    db.commit()


def labels(form: Json) -> list[str]:
    return [question["label"] for question in form["questions"]]


# --- Access -----------------------------------------------------------------


@pytest.mark.parametrize(
    ("method", "path", "has_body"), [("GET", "", False), ("POST", "", True), *FORM_ENDPOINTS]
)
def test_requires_login(raw_client: TestClient, method: str, path: str, has_body: bool) -> None:
    body = form_input(RATING) if has_body else None
    response = raw_client.request(method, URL + path.format(id=1), json=body)
    assert response.status_code == 401
    assert response.json()["code"] == "UNAUTHORIZED"


@pytest.mark.parametrize(("method", "path", "has_body"), FORM_ENDPOINTS)
def test_other_users_form_is_not_found(
    api: Api, other_api: Api, method: str, path: str, has_body: bool
) -> None:
    form = api.create(RATING)
    body = form_input(title="Stolen") if has_body else None
    error = other_api.call(method, path.format(id=form["id"]), 404, json=body)
    assert error == {"detail": "Form not found", "code": "NOT_FOUND"}
    assert api.call("GET", f"/{form['id']}") == form
    assert other_api.call("GET")["total"] == 0


@pytest.mark.parametrize("form_id", [0, -1, 999, 2**31, 10**30])
@pytest.mark.parametrize(("method", "path", "has_body"), FORM_ENDPOINTS)
def test_missing_form(api: Api, method: str, path: str, has_body: bool, form_id: int) -> None:
    body = form_input(RATING) if has_body else None
    api.call(method, path.format(id=form_id), 404, json=body)


def test_get_owned_form(api: Api, db: Session, user: User, other_user: User) -> None:
    form = api.create()
    assert form_service.get_owned_form(db, form["id"], user.id).id == form["id"]
    with pytest.raises(NotFoundError):
        form_service.get_owned_form(db, form["id"], other_user.id)


# --- Create -----------------------------------------------------------------


def test_create(api: Api) -> None:
    form = api.create(RATING, TEXT, CHOICE)
    assert set(form) == {
        "id",
        "public_id",
        "title",
        "description",
        "status",
        "thank_you_message",
        "collect_contact",
        "response_count",
        "questions",
        "created_at",
        "updated_at",
    }
    assert form["title"] == "Cafe feedback"
    assert form["description"] == "Tell us"
    assert form["thank_you_message"] == "Thanks"
    assert form["collect_contact"] is True
    assert form["status"] == "draft"
    assert form["response_count"] == 0
    assert len(form["public_id"]) >= 20
    for position, (question, sent) in enumerate(
        zip(form["questions"], [RATING, TEXT, CHOICE], strict=True)
    ):
        assert question == sent | {"id": question["id"], "position": position}
    assert api.call("GET", f"/{form['id']}") == form


def test_create_with_only_required_fields(api: Api) -> None:
    form = api.call("POST", expect=201, json={"title": "Empty", "questions": []})
    assert form["questions"] == []
    assert form["description"] is None
    assert form["thank_you_message"] is None
    assert form["collect_contact"] is False


def test_text_is_trimmed_and_blank_optional_text_is_null(api: Api) -> None:
    form = api.create(
        CHOICE | {"label": "  Visit ", "options": [" A", "B "]},
        title="  Title\n",
        description="   ",
        thank_you_message="",
    )
    assert form["title"] == "Title"
    assert form["description"] is None
    assert form["thank_you_message"] is None
    assert form["questions"][0]["label"] == "Visit"
    assert form["questions"][0]["options"] == ["A", "B"]


def test_accepts_values_at_the_limits(api: Api) -> None:
    options = [f"{i:02}".ljust(200, "é") for i in range(20)]
    question = CHOICE | {"type": "multiple_choice", "label": "l" * 500, "options": options}
    form = api.create(
        *[question] * 50,
        title=" " + "t" * 200 + " ",
        description="d" * 2000,
        thank_you_message="m" * 2000,
    )
    assert len(form["questions"]) == 50
    assert form["questions"][49]["options"] == options


@pytest.mark.parametrize(
    "fields",
    [
        {"title": ""},
        {"title": "  "},
        {"title": None},
        {"title": "t" * 201},
        {"title": "nul\x00"},
        {"description": "d" * 2001},
        {"thank_you_message": "m" * 2001},
        {"collect_contact": None},
        {"questions": None},
        {"questions": [TEXT] * 51},
        {"questions": [TEXT | {"label": " "}]},
        {"questions": [TEXT | {"label": "l" * 501}]},
        {"questions": [TEXT | {"type": "date"}]},
        {"questions": [CHOICE | {"options": None}]},
        {"questions": [CHOICE | {"options": []}]},
        {"questions": [CHOICE | {"options": ["One"]}]},
        {"questions": [CHOICE | {"options": [str(i) for i in range(21)]}]},
        {"questions": [CHOICE | {"options": ["Same", " Same "]}]},
        {"questions": [CHOICE | {"options": ["A", " "]}]},
        {"questions": [CHOICE | {"options": ["A", "b" * 201]}]},
        {"questions": [CHOICE | {"options": ["A", "nul\x00"]}]},
    ],
)
def test_invalid_input_is_rejected_by_create_and_update(api: Api, fields: Json) -> None:
    form = api.create(RATING)
    body = form_input(RATING) | fields
    api.call("POST", "", 422, json=body)
    api.call("PUT", f"/{form['id']}", 422, json=body)
    assert api.call("GET", f"/{form['id']}") == form
    assert api.call("GET")["total"] == 1


def test_questions_must_be_sent(api: Api) -> None:
    form = api.create(RATING)
    api.call("PUT", f"/{form['id']}", 422, json={"title": "No questions key"})


@pytest.mark.parametrize("question", [RATING, TEXT])
@pytest.mark.parametrize("options", [["A", "B"], [], [""]])
def test_options_of_other_types_become_null(api: Api, question: Json, options: list[str]) -> None:
    form = api.create(question | {"options": options})
    assert form["questions"][0]["options"] is None


def test_create_rejects_question_ids(api: Api) -> None:
    question = api.create(RATING)["questions"][0]
    error = api.call("POST", "", 400, json=form_input(question))
    assert error["code"] == "INVALID_QUESTION_ID"


# --- List -------------------------------------------------------------------


def test_list_is_newest_first_and_paginated(api: Api, db: Session, user: User) -> None:
    # One transaction gives every form the same created_at, so the id breaks the tie.
    db.add_all([Form(user_id=user.id, title=f"Form {i}") for i in range(5)])
    db.commit()
    newest = api.create(title="Newest")

    seen: list[Json] = []
    for page, size in ((1, 4), (2, 2), (3, 0)):
        result = api.call("GET", params={"page": page, "per_page": 4})
        assert (result["total"], result["page"], result["per_page"]) == (6, page, 4)
        assert len(result["items"]) == size
        seen += result["items"]
    assert seen[0] == {
        key: newest[key]
        for key in ("id", "public_id", "title", "status", "response_count", "created_at")
    }
    assert [form["id"] for form in seen] == sorted((form["id"] for form in seen), reverse=True)


def test_list_default_page_and_invalid_parameters(api: Api) -> None:
    assert api.call("GET") == {"items": [], "total": 0, "page": 1, "per_page": 20}
    for params in ({"page": 0}, {"per_page": 101}, {"status": "deleted"}):
        api.call("GET", "", 422, params=params)


def test_list_filters_by_status(api: Api) -> None:
    draft, published, closed = (api.create(RATING) for _ in range(3))
    api.call("POST", f"/{published['id']}/publish")
    api.call("POST", f"/{closed['id']}/close")
    for status, form in (("draft", draft), ("published", published), ("closed", closed)):
        result = api.call("GET", params={"status": status})
        assert [item["id"] for item in result["items"]] == [form["id"]]
        assert result["total"] == 1


def test_response_count_without_extra_queries(api: Api, other_api: Api, db: Session) -> None:
    first, second, _ = (api.create(RATING, TEXT) for _ in range(3))
    foreign = other_api.create(RATING)
    add_response(db, foreign, {"question_id": foreign["questions"][0]["id"], "rating_value": 1})
    rating, text = (question["id"] for question in first["questions"])
    for _ in range(2):
        add_response(
            db,
            first,
            {"question_id": rating, "rating_value": 5},
            {"question_id": text, "text_value": "Nice"},
        )
    add_response(db, second)

    statements: list[str] = []

    def record(_connection: Any, _cursor: Any, statement: str, *_: Any) -> None:
        statements.append(statement)

    event.listen(engine, "before_cursor_execute", record)
    try:
        items = api.call("GET")["items"]
    finally:
        event.remove(engine, "before_cursor_execute", record)
    assert [item["response_count"] for item in items] == [0, 1, 2]
    assert len([s for s in statements if "FROM responses" in s]) == 1
    assert len([s for s in statements if "FROM forms" in s]) == 2
    assert api.call("GET", f"/{first['id']}")["response_count"] == 2


# --- Update -----------------------------------------------------------------


def test_update_fields(api: Api) -> None:
    form = api.create(RATING)
    updated = api.put(
        form,
        *form["questions"],
        title="New title",
        description=None,
        thank_you_message="Bye",
        collect_contact=False,
    )
    assert updated == form | {
        "title": "New title",
        "description": None,
        "thank_you_message": "Bye",
        "collect_contact": False,
        "updated_at": updated["updated_at"],
    }
    assert updated["updated_at"] > form["updated_at"]
    assert api.call("GET", f"/{form['id']}") == updated


def test_update_adds_edits_removes_and_reorders(api: Api, db: Session) -> None:
    form = api.create(RATING, TEXT, CHOICE)
    rating, text, choice = form["questions"]
    updated = api.put(
        form,
        choice | {"options": ["Dinner", "Brunch"]},
        TEXT | {"label": "New"},
        rating | {"label": "Edited", "is_required": False},
    )
    assert labels(updated) == ["Visit", "New", "Edited"]
    assert [question["position"] for question in updated["questions"]] == [0, 1, 2]
    assert updated["questions"][0]["id"] == choice["id"]
    assert updated["questions"][0]["options"] == ["Dinner", "Brunch"]
    assert updated["questions"][2]["id"] == rating["id"]
    assert updated["questions"][2]["is_required"] is False
    # Only questions changed, and that still counts as an edit of the form.
    assert updated["updated_at"] > form["updated_at"]
    assert db.get(Question, text["id"]) is None


def test_update_can_change_type_of_unanswered_question(api: Api) -> None:
    form = api.create(CHOICE)
    updated = api.put(form, form["questions"][0] | {"type": "text"})
    assert updated["questions"][0] == form["questions"][0] | {"type": "text", "options": None}


def test_update_archives_answered_question_and_keeps_answers(api: Api, db: Session) -> None:
    form = api.create(RATING, TEXT)
    rating, text = form["questions"]
    add_response(db, form, {"question_id": rating["id"], "rating_value": 4})

    updated = api.put(form, text)
    assert labels(updated) == ["Comments"]
    assert updated["questions"][0]["position"] == 0
    assert updated["response_count"] == 1
    db.expire_all()
    archived = db.get_one(Question, rating["id"])
    assert archived.is_archived
    assert [answer.rating_value for answer in archived.answers] == [4]

    # An archived question cannot come back, and later edits leave it alone.
    assert api.put(form, rating, text, expect=400)["code"] == "INVALID_QUESTION_ID"
    api.put(form)
    db.expire_all()
    assert db.scalar(select(func.count(Answer.id))) == 1


def test_update_rejects_type_change_of_answered_question(api: Api, db: Session) -> None:
    form = api.create(RATING, TEXT)
    rating, text = form["questions"]
    add_response(db, form, {"question_id": rating["id"], "rating_value": 4})

    changed = rating | {"type": "text"}
    error = api.put(form, TEXT, text | {"label": "Edited"}, changed, title="New", expect=409)
    assert error["code"] == "QUESTION_HAS_ANSWERS"
    assert api.call("GET", f"/{form['id']}") == form | {"response_count": 1}


def test_update_options_of_answered_question_keeps_stored_text(api: Api, db: Session) -> None:
    form = api.create(CHOICE)
    question = form["questions"][0]
    add_response(db, form, {"question_id": question["id"], "selected_options": ["Lunch"]})

    updated = api.put(form, question | {"label": "When?", "options": ["Dinner", "Brunch"]})
    assert updated["questions"][0]["id"] == question["id"]
    assert updated["questions"][0]["options"] == ["Dinner", "Brunch"]
    assert db.scalar(select(Answer.selected_options)) == ["Lunch"]


def test_update_rejects_unknown_foreign_and_repeated_ids(api: Api, other_api: Api) -> None:
    form = api.create(RATING)
    own = form["questions"][0]
    second = api.create(RATING)["questions"][0]
    foreign = other_api.create(RATING)["questions"][0]
    for questions in ([own, second], [own, foreign], [own, own], [own | {"id": 10**30}]):
        error = api.put(form, *questions, title="New", expect=400)
        assert error["code"] == "INVALID_QUESTION_ID"
    assert api.call("GET", f"/{form['id']}") == form


def test_update_keeps_status_and_at_least_one_question_when_published(api: Api) -> None:
    form = api.create(RATING)
    api.call("POST", f"/{form['id']}/publish")
    assert api.put(form, expect=400)["code"] == "FORM_HAS_NO_QUESTIONS"

    updated = api.put(form, TEXT)
    assert updated["status"] == "published"
    assert updated["public_id"] == form["public_id"]
    assert labels(updated) == ["Comments"]

    api.call("POST", f"/{form['id']}/close")
    assert api.put(form)["questions"] == []


# --- Publish and close ------------------------------------------------------


def test_publish_and_close(api: Api) -> None:
    form = api.create(RATING)
    previous = form
    for action, status in (
        ("publish", "published"),
        ("publish", "published"),
        ("close", "closed"),
        ("close", "closed"),
        ("publish", "published"),
    ):
        result = api.call("POST", f"/{form['id']}/{action}")
        assert result == form | {"status": status, "updated_at": result["updated_at"]}
        if status == previous["status"]:
            assert result == previous
        previous = result
    assert api.call("GET", f"/{form['id']}") == previous


def test_publish_needs_an_active_question(api: Api, db: Session) -> None:
    form = api.create()
    error = api.call("POST", f"/{form['id']}/publish", 400)
    assert error["code"] == "FORM_HAS_NO_QUESTIONS"

    form = api.put(form, RATING)
    add_response(db, form, {"question_id": form["questions"][0]["id"], "rating_value": 3})
    api.put(form)  # Archives the only question.
    api.call("POST", f"/{form['id']}/publish", 400)
    assert api.call("GET", f"/{form['id']}")["status"] == "draft"


# --- Duplicate --------------------------------------------------------------


def test_duplicate(api: Api, db: Session) -> None:
    form = api.create(RATING, TEXT, CHOICE)
    rating, text, choice = form["questions"]
    db.add(QRCode(form_id=form["id"], label="Table 1"))
    add_response(db, form, {"question_id": rating["id"], "rating_value": 3})
    api.put(form, text, choice)  # Archives the rating.
    original = api.call("POST", f"/{form['id']}/publish")

    copy = api.call("POST", f"/{form['id']}/duplicate", 201)
    assert copy["title"] == "Cafe feedback (copy)"
    assert copy["status"] == "draft"
    assert copy["response_count"] == 0
    assert copy["id"] != form["id"]
    assert copy["public_id"] != form["public_id"]
    for key in ("description", "thank_you_message", "collect_contact"):
        assert copy[key] == form[key]
    for question, source in zip(copy["questions"], original["questions"], strict=True):
        assert question["id"] != source["id"]
        assert question == source | {"id": question["id"]}
    questions = select(func.count(Question.id)).where(Question.form_id == copy["id"])
    assert db.scalar(questions) == 2
    assert db.scalar(select(func.count(QRCode.id)).where(QRCode.form_id == copy["id"])) == 0
    assert api.call("GET", f"/{form['id']}") == original


def test_duplicate_title_stays_within_the_limit(api: Api) -> None:
    form = api.create(title="t" * 200)
    copy = api.call("POST", f"/{form['id']}/duplicate", 201)
    assert copy["title"] == "t" * 193 + " (copy)"


# --- Delete -----------------------------------------------------------------


def test_delete_removes_all_data_of_that_form_only(api: Api, db: Session) -> None:
    form, kept = api.create(RATING), api.create(RATING)
    for item in (form, kept):
        db.add(
            Response(
                form_id=item["id"],
                qr_code=QRCode(form_id=item["id"], label="Door"),
                answers=[Answer(question_id=item["questions"][0]["id"], rating_value=2)],
                sentiment=SentimentResult(),
            )
        )
    db.commit()

    api.call("DELETE", f"/{form['id']}", 204)
    api.call("GET", f"/{form['id']}", 404)
    api.call("DELETE", f"/{form['id']}", 404)
    for model in (Form, Question, QRCode, Response, Answer, SentimentResult):
        assert db.scalar(select(func.count(model.id))) == 1
    assert api.call("GET", f"/{kept['id']}")["response_count"] == 1


# --- Concurrency ------------------------------------------------------------


def test_edit_waits_for_a_submission_and_keeps_its_answer(api: Api, db: Session) -> None:
    form = api.create(RATING, TEXT)
    rating, text = form["questions"]

    # What the public endpoint does: lock the form FOR SHARE, insert, commit.
    db.scalar(select(Form).where(Form.id == form["id"]).with_for_update(read=True))
    answer = Answer(question_id=rating["id"], rating_value=5)
    db.add(Response(form_id=form["id"], answers=[answer]))
    db.flush()

    with ThreadPoolExecutor(1) as pool:
        edit = pool.submit(api.put, form, text)
        try:
            with pytest.raises(TimeoutError):
                edit.result(timeout=0.7)
        finally:
            db.commit()
        assert labels(edit.result(timeout=10)) == ["Comments"]

    db.expire_all()
    assert db.get_one(Question, rating["id"]).is_archived
    assert db.scalar(select(Answer.rating_value)) == 5


def test_submission_waits_for_an_edit(api: Api, db: Session, user: User) -> None:
    form = api.create(RATING)
    form_service.get_owned_form(db, form["id"], user.id, for_update=True)
    share_lock = (
        select(Form.id).where(Form.id == form["id"]).with_for_update(read=True, nowait=True)
    )
    with SessionLocal() as submission:
        with pytest.raises(OperationalError):
            submission.scalar(share_lock)
        submission.rollback()
        db.rollback()
        assert submission.scalar(share_lock) == form["id"]
