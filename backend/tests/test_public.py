"""Tests for the public form page: viewing a form, scans and submissions."""

import json
from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor, TimeoutError
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import (
    Answer,
    Form,
    FormStatus,
    QRCode,
    Question,
    QuestionType,
    Response,
    SentimentResult,
    SentimentStatus,
    User,
)
from app.rate_limit import limiter
from app.schemas.form import FormInput
from app.services import form_service, sentiment_service

URL = "/api/v1/public/forms"
Json = dict[str, Any]
MakeForm = Callable[..., Form]


@pytest.fixture(autouse=True)
def analyzed(monkeypatch: pytest.MonkeyPatch) -> list[int]:
    """Replace the analysis and record the response ids it was started for."""
    calls: list[int] = []
    monkeypatch.setattr(sentiment_service, "analyze_response", calls.append)
    return calls


@pytest.fixture
def make_form(db: Session, user: User) -> MakeForm:
    def _make(**fields: Any) -> Form:
        values: Json = {
            "user_id": user.id,
            "title": "Cafe",
            "description": "Tell us",
            "thank_you_message": "Thanks!",
            "status": FormStatus.PUBLISHED,
            "collect_contact": True,
            "questions": [
                Question(type=QuestionType.RATING, label="Overall", is_required=True, position=0),
                Question(type=QuestionType.TEXT, label="Comments", position=1),
                Question(
                    type=QuestionType.SINGLE_CHOICE,
                    label="Visit",
                    options=["Lunch", "Dinner"],
                    position=2,
                ),
                Question(
                    type=QuestionType.MULTIPLE_CHOICE,
                    label="Liked",
                    options=["Food", "Staff", "Music"],
                    position=3,
                ),
                Question(type=QuestionType.TEXT, label="Old", is_archived=True, position=4),
            ],
        }
        form = Form(**(values | fields))
        db.add(form)
        db.commit()
        return form

    return _make


@pytest.fixture
def form(make_form: MakeForm) -> Form:
    return make_form()


def q(form: Form, label: str) -> int:
    return next(question.id for question in form.questions if question.label == label)


def answer(form: Form, label: str, value: Any) -> Json:
    question = next(question for question in form.questions if question.label == label)
    field = {"rating": "rating_value", "text": "text_value"}.get(question.type, "selected_options")
    return {"question_id": question.id, field: value}


def body(*answers: Json, **fields: Any) -> Json:
    contact = {"src": None, "customer_name": None, "customer_email": None}
    return contact | {"answers": list(answers)} | fields


def submit(client: TestClient, public_id: str, data: Json, expect: int = 201) -> Any:
    response = client.post(f"{URL}/{public_id}/responses", json=data)
    assert response.status_code == expect, response.text
    return response.json()


def count(db: Session, model: Any) -> int:
    return db.scalar(select(func.count()).select_from(model)) or 0


def add_qr(db: Session, form: Form, label: str = "Table 1") -> QRCode:
    qr_code = QRCode(form_id=form.id, label=label)
    db.add(qr_code)
    db.commit()
    return qr_code


# --- Viewing a form ---------------------------------------------------------


def test_get_public_form(raw_client: TestClient, form: Form) -> None:
    response = raw_client.get(f"{URL}/{form.public_id}")
    assert response.status_code == 200
    data = response.json()
    assert set(data) == {
        "public_id",
        "title",
        "description",
        "thank_you_message",
        "collect_contact",
        "questions",
    }
    assert data["public_id"] == form.public_id
    labels = [question["label"] for question in data["questions"]]
    assert labels == ["Overall", "Comments", "Visit", "Liked"]
    assert data["questions"][2] == {
        "id": q(form, "Visit"),
        "type": "single_choice",
        "label": "Visit",
        "options": ["Lunch", "Dinner"],
        "is_required": False,
        "position": 2,
    }


@pytest.mark.parametrize("status", [FormStatus.DRAFT, FormStatus.CLOSED, None])
def test_unpublished_or_missing_form(
    raw_client: TestClient, db: Session, make_form: MakeForm, status: FormStatus | None
) -> None:
    form = make_form(status=status or FormStatus.PUBLISHED)
    url = f"{URL}/{form.public_id if status else 'missing'}"
    rating = body(answer(form, "Overall", 5))
    for response in (
        raw_client.get(url),
        raw_client.post(f"{url}/scan", json={"src": None}),
        raw_client.post(f"{url}/responses", json=rating),
    ):
        assert response.status_code == 404
        assert response.json() == {"detail": "Form not found", "code": "NOT_FOUND"}
    assert count(db, Response) == 0


def test_internal_id_is_not_accepted(raw_client: TestClient, form: Form) -> None:
    assert raw_client.get(f"{URL}/{form.id}").status_code == 404


# --- Scans ------------------------------------------------------------------


def scan(client: TestClient, public_id: str, src: Any) -> int:
    return client.post(f"{URL}/{public_id}/scan", json={"src": src}).status_code


def test_scan(raw_client: TestClient, db: Session, form: Form) -> None:
    qr_code, untouched = add_qr(db, form), add_qr(db, form, "Table 2")
    updated_at = qr_code.updated_at
    assert [scan(raw_client, form.public_id, qr_code.token) for _ in range(3)] == [204] * 3
    db.expire_all()
    assert (qr_code.scan_count, untouched.scan_count) == (3, 0)
    assert qr_code.updated_at == updated_at


def test_scan_ignores_unknown_src(
    raw_client: TestClient, db: Session, form: Form, make_form: MakeForm
) -> None:
    foreign = add_qr(db, make_form())
    for src in ("unknown", "", None, "a\x00b", "x" * 5000, foreign.token):
        assert scan(raw_client, form.public_id, src) == 204
    db.expire_all()
    assert foreign.scan_count == 0


def test_simultaneous_scans_are_all_counted(
    raw_client: TestClient, db: Session, form: Form
) -> None:
    qr_code = add_qr(db, form)
    public_id, token = form.public_id, qr_code.token
    with ThreadPoolExecutor(8) as executor:
        statuses = list(executor.map(lambda _: scan(raw_client, public_id, token), range(24)))
    assert statuses == [204] * 24
    db.expire_all()
    assert qr_code.scan_count == 24


# --- Submitting -------------------------------------------------------------


def test_submit(raw_client: TestClient, db: Session, form: Form, analyzed: list[int]) -> None:
    qr_code = add_qr(db, form)
    updated_at = form.updated_at
    data = body(
        answer(form, "Overall", 4),
        answer(form, "Comments", "  Great soup  "),
        answer(form, "Visit", ["Lunch"]),
        answer(form, "Liked", ["Music", "Food"]),
        src=qr_code.token,
        customer_name="  Ana ",
        customer_email=" ana@example.com ",
    )
    assert submit(raw_client, form.public_id, data) == {"thank_you_message": "Thanks!"}

    response = db.scalars(select(Response)).one()
    assert (response.form_id, response.qr_code_id) == (form.id, qr_code.id)
    assert (response.customer_name, response.customer_email) == ("Ana", "ana@example.com")
    stored = {
        item.question_id: (item.rating_value, item.text_value, item.selected_options)
        for item in response.answers
    }
    assert stored == {
        q(form, "Overall"): (4, None, None),
        q(form, "Comments"): (None, "Great soup", None),
        q(form, "Visit"): (None, None, ["Lunch"]),
        q(form, "Liked"): (None, None, ["Music", "Food"]),
    }
    assert response.sentiment is not None
    assert response.sentiment.status == SentimentStatus.PENDING
    assert analyzed == [response.id]
    db.expire_all()
    assert form.updated_at == updated_at


def test_only_answers_are_required_in_the_body(raw_client: TestClient, form: Form) -> None:
    submit(raw_client, form.public_id, {"answers": [answer(form, "Overall", 1)]})


@pytest.mark.parametrize("comment", [None, "", " \n "])
def test_blank_answers_are_left_out(
    raw_client: TestClient, db: Session, form: Form, analyzed: list[int], comment: str | None
) -> None:
    data = body(
        answer(form, "Overall", 5),
        answer(form, "Comments", comment),
        answer(form, "Visit", []),
        answer(form, "Liked", None),
    )
    submit(raw_client, form.public_id, data)
    assert db.scalars(select(Answer.question_id)).all() == [q(form, "Overall")]
    assert db.scalar(select(SentimentResult.status)) == SentimentStatus.SKIPPED
    assert analyzed == []


def test_text_limit_applies_after_trimming(raw_client: TestClient, form: Form) -> None:
    rating = answer(form, "Overall", 5)
    fits = body(rating, answer(form, "Comments", f"  {'x' * 2000}  "))
    submit(raw_client, form.public_id, fits)
    too_long = body(rating, answer(form, "Comments", "x" * 2001))
    assert submit(raw_client, form.public_id, too_long, 400) == {
        "detail": '"Comments" can have at most 2000 characters',
        "code": "INVALID_ANSWER",
    }


@pytest.mark.parametrize(
    ("label", "value"),
    [
        ("Overall", {"rating_value": 0}),
        ("Overall", {"rating_value": 6}),
        ("Overall", {"rating_value": 10**30}),
        ("Overall", {"text_value": "5"}),
        ("Overall", {"rating_value": 5, "text_value": "5"}),
        ("Comments", {"rating_value": 5}),
        ("Comments", {"selected_options": ["Lunch"]}),
        ("Comments", {"text_value": "a\x00b"}),
        ("Visit", {"text_value": "Lunch"}),
        ("Visit", {"selected_options": ["Lunch", "Dinner"]}),
        ("Visit", {"selected_options": ["Brunch"]}),
        ("Visit", {"selected_options": ["lunch"]}),
        ("Liked", {"rating_value": 1}),
        ("Liked", {"selected_options": ["Food", "Food"]}),
        ("Liked", {"selected_options": ["Food", "Parking"]}),
        ("Liked", {"selected_options": ["Food\x00"]}),
    ],
)
def test_invalid_answer(
    raw_client: TestClient, db: Session, form: Form, label: str, value: Json
) -> None:
    others = [answer(form, "Overall", 5)] if label != "Overall" else []
    data = body(*others, {"question_id": q(form, label)} | value)
    error = submit(raw_client, form.public_id, data, 400)
    assert error["code"] == "INVALID_ANSWER"
    assert error["detail"].startswith(f'"{label}" ')
    assert count(db, Response) == 0


@pytest.mark.parametrize(
    "changes",
    [
        {"answers": None},
        {"answers": [{"question_id": 1, "rating_value": "5"}]},
        {"answers": [{"question_id": 1, "rating_value": True}]},
        {"answers": [{"question_id": 1, "rating_value": 4.5}]},
        {"answers": [{"question_id": "1", "rating_value": 5}]},
        {"answers": [{"rating_value": 5}]},
        {"answers": [{"question_id": 1, "text_value": 5}]},
        {"answers": [{"question_id": 1, "selected_options": "Lunch"}]},
        {"answers": [{"question_id": 1, "selected_options": ["x"] * 21}]},
        {"answers": [{"question_id": 1, "rating_value": 5}] * 51},
        {"customer_name": 5},
    ],
)
def test_malformed_body(raw_client: TestClient, form: Form, changes: Json) -> None:
    submit(raw_client, form.public_id, body(answer(form, "Overall", 5)) | changes, 422)


@pytest.mark.parametrize(
    ("field", "expect", "code"),
    [
        ("text_value", 400, "INVALID_ANSWER"),
        ("customer_name", 400, "INVALID_NAME"),
        ("customer_email", 400, "INVALID_EMAIL"),
        ("src", 201, None),
    ],
)
def test_lone_surrogates(
    raw_client: TestClient, db: Session, form: Form, field: str, expect: int, code: str | None
) -> None:
    """Such text is valid JSON, but PostgreSQL cannot store it."""
    bad = "\ud800@example.com"
    if field == "text_value":
        data = body(answer(form, "Overall", 5), answer(form, "Comments", bad))
    else:
        data = body(answer(form, "Overall", 5), **{field: bad})
    response = raw_client.post(
        f"{URL}/{form.public_id}/responses",
        # json.dumps escapes the surrogate, which the client's own encoder refuses to send.
        content=json.dumps(data),
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == expect
    assert response.json().get("code") == code
    assert count(db, Response) == (1 if expect == 201 else 0)


def test_unknown_questions(
    raw_client: TestClient, db: Session, form: Form, make_form: MakeForm
) -> None:
    foreign = make_form()
    for question_id in (10**30, -1, q(form, "Old"), q(foreign, "Comments")):
        data = body(answer(form, "Overall", 5), {"question_id": question_id, "text_value": "Hi"})
        assert submit(raw_client, form.public_id, data, 400)["code"] == "UNKNOWN_QUESTION"
    assert count(db, Response) == 0


def test_duplicate_answer(raw_client: TestClient, db: Session, form: Form) -> None:
    data = body(answer(form, "Overall", 5), answer(form, "Overall", None))
    assert submit(raw_client, form.public_id, data, 400) == {
        "detail": '"Overall" was answered more than once',
        "code": "DUPLICATE_ANSWER",
    }
    assert count(db, Response) == 0


def test_missing_required_answer(raw_client: TestClient, form: Form) -> None:
    for item in (answer(form, "Comments", "Hi"), answer(form, "Overall", None)):
        error = submit(raw_client, form.public_id, body(item), 400)
        assert error == {"detail": '"Overall" is required', "code": "ANSWER_REQUIRED"}


@pytest.mark.parametrize(
    ("type_", "options", "value"),
    [(QuestionType.TEXT, None, "  "), (QuestionType.MULTIPLE_CHOICE, ["A", "B"], [])],
)
def test_required_answer_cannot_be_blank(
    raw_client: TestClient,
    make_form: MakeForm,
    type_: QuestionType,
    options: list[str] | None,
    value: Any,
) -> None:
    question = Question(type=type_, label="Why", options=options, is_required=True, position=0)
    form = make_form(questions=[question])
    error = submit(raw_client, form.public_id, body(answer(form, "Why", value)), 400)
    assert error["code"] == "ANSWER_REQUIRED"


def test_empty_submission(raw_client: TestClient, db: Session, make_form: MakeForm) -> None:
    form = make_form(questions=[Question(type=QuestionType.TEXT, label="Comments", position=0)])
    for data in (body(), body(answer(form, "Comments", " "), customer_name="Ana")):
        assert submit(raw_client, form.public_id, data, 400)["code"] == "EMPTY_SUBMISSION"
    assert count(db, Response) == 0


def test_unknown_src_does_not_block(
    raw_client: TestClient, db: Session, form: Form, make_form: MakeForm
) -> None:
    foreign = add_qr(db, make_form())
    sources = ("unknown", "", "a\x00b", "x" * 5000, foreign.token)
    for src in sources:
        submit(raw_client, form.public_id, body(answer(form, "Overall", 5), src=src))
    assert db.scalars(select(Response.qr_code_id)).all() == [None] * len(sources)


# --- Contact details --------------------------------------------------------


@pytest.mark.parametrize(
    ("contact", "code"),
    [
        ({"customer_email": "not-an-email"}, "INVALID_EMAIL"),
        ({"customer_email": f"{'a' * 250}@example.com"}, "INVALID_EMAIL"),
        ({"customer_email": "a\x00@example.com"}, "INVALID_EMAIL"),
        ({"customer_name": "x" * 256}, "INVALID_NAME"),
        ({"customer_name": "a\x00b"}, "INVALID_NAME"),
    ],
)
def test_contact_is_checked_only_when_collected(
    raw_client: TestClient, db: Session, make_form: MakeForm, contact: Json, code: str
) -> None:
    form = make_form()
    data = body(answer(form, "Overall", 5), **contact)
    assert submit(raw_client, form.public_id, data, 400)["code"] == code
    assert count(db, Response) == 0

    form = make_form(collect_contact=False)
    submit(raw_client, form.public_id, body(answer(form, "Overall", 5), **contact))
    response = db.scalars(select(Response)).one()
    assert (response.customer_name, response.customer_email) == (None, None)


@pytest.mark.parametrize(
    ("collect_contact", "name", "email"),
    [(False, "Ana", "ana@example.com"), (True, " ", "")],
    ids=["not collected", "blank"],
)
def test_contact_is_stored_as_null(
    raw_client: TestClient,
    db: Session,
    make_form: MakeForm,
    collect_contact: bool,
    name: str,
    email: str,
) -> None:
    form = make_form(collect_contact=collect_contact)
    data = body(answer(form, "Overall", 5), customer_name=name, customer_email=email)
    submit(raw_client, form.public_id, data)
    response = db.scalars(select(Response)).one()
    assert (response.customer_name, response.customer_email) == (None, None)


# --- Sentiment --------------------------------------------------------------


def test_review_is_committed_before_analysis(
    raw_client: TestClient, db: Session, form: Form, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen: list[SentimentStatus | None] = []

    def _analyze(response_id: int) -> None:
        # `db` is another connection, so it sees only committed data.
        status = select(SentimentResult.status).where(SentimentResult.response_id == response_id)
        seen.append(db.scalar(status))

    monkeypatch.setattr(sentiment_service, "analyze_response", _analyze)
    data = body(answer(form, "Overall", 1), answer(form, "Comments", "Cold"))
    submit(raw_client, form.public_id, data)
    assert seen == [SentimentStatus.PENDING]


def test_review_survives_failing_analysis(
    raw_client: TestClient, db: Session, form: Form, monkeypatch: pytest.MonkeyPatch
) -> None:
    def _fail(_: int) -> None:
        raise RuntimeError("analysis crashed")

    monkeypatch.setattr(sentiment_service, "analyze_response", _fail)
    data = body(answer(form, "Overall", 1), answer(form, "Comments", "Cold"))
    # The test client re-raises background errors, which happen after the 201 was sent.
    with pytest.raises(RuntimeError, match="analysis crashed"):
        submit(raw_client, form.public_id, data)
    assert "Cold" in db.scalars(select(Answer.text_value)).all()
    assert db.scalar(select(SentimentResult.status)) == SentimentStatus.PENDING


# --- Concurrency ------------------------------------------------------------


@pytest.fixture
def pool() -> Iterator[ThreadPoolExecutor]:
    with ThreadPoolExecutor(1) as executor:
        yield executor


def test_submission_waits_for_an_edit_and_sees_it(
    raw_client: TestClient, db: Session, user: User, form: Form, pool: ThreadPoolExecutor
) -> None:
    """The customer is told that the form changed; the answer is not attached to nothing."""
    form_id, user_id = form.id, user.id
    data = body(answer(form, "Overall", 5), answer(form, "Comments", "Hi"))
    overall = {"id": q(form, "Overall"), "type": "rating", "label": "Overall"}
    edit = FormInput.model_validate({"title": "Edited", "questions": [overall]})

    form_service.get_owned_form(db, form_id, user_id, for_update=True)
    submission = pool.submit(submit, raw_client, form.public_id, data, 400)
    try:
        with pytest.raises(TimeoutError):
            submission.result(timeout=0.7)
        form_service.update_form(db, form_id, user_id, edit)
    finally:
        db.rollback()
    assert submission.result(timeout=10)["code"] == "UNKNOWN_QUESTION"
    assert count(db, Response) == 0


def test_submission_waiting_for_a_close_is_refused(
    raw_client: TestClient, db: Session, user: User, form: Form, pool: ThreadPoolExecutor
) -> None:
    form_id, user_id = form.id, user.id
    data = body(answer(form, "Overall", 5))
    form_service.get_owned_form(db, form_id, user_id, for_update=True)
    submission = pool.submit(submit, raw_client, form.public_id, data, 404)
    try:
        with pytest.raises(TimeoutError):
            submission.result(timeout=0.7)
        form_service.close_form(db, form_id, user_id)
    finally:
        db.rollback()
    assert submission.result(timeout=10)["code"] == "NOT_FOUND"
    assert count(db, Response) == 0


def test_submissions_do_not_block_each_other(
    raw_client: TestClient, db: Session, form: Form, pool: ThreadPoolExecutor
) -> None:
    public_id, data = form.public_id, body(answer(form, "Overall", 5))
    db.scalar(select(Form).where(Form.id == form.id).with_for_update(read=True))
    submission = pool.submit(submit, raw_client, public_id, data)
    try:
        submission.result(timeout=5)
    finally:
        db.rollback()


# --- Rate limits ------------------------------------------------------------


@pytest.fixture
def rate_limited(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    limiter.reset()
    monkeypatch.setattr(limiter, "enabled", True)
    yield
    limiter.reset()


@pytest.mark.usefixtures("rate_limited")
def test_rate_limits_count_all_forms_together(
    raw_client: TestClient, db: Session, make_form: MakeForm
) -> None:
    forms = [make_form(), make_form()]
    requests = [(form.public_id, body(answer(form, "Overall", 5))) for form in forms]
    for public_id, data in requests * 5:
        submit(raw_client, public_id, data)
    for public_id, data in requests:
        assert submit(raw_client, public_id, data, 429)["code"] == "RATE_LIMITED"
    assert count(db, Response) == 10

    # Scans have their own allowance.
    assert [scan(raw_client, public_id, None) for public_id, _ in requests * 15] == [204] * 30
    assert scan(raw_client, forms[0].public_id, None) == 429
