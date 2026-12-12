"""Tests for /analytics: totals, date ranges, trends, QR stats and isolation."""

from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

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
from app.services import analytics_service
from app.services.analytics_service import DateRange

API = "/api/v1/analytics"
ENDPOINTS = ["summary", "trends", "qr-codes"]
TODAY = date(2026, 3, 15)
NOON = datetime(2026, 3, 15, 12, tzinfo=UTC)
NO_SENTIMENT = {"positive": 0, "neutral": 0, "negative": 0}


@pytest.fixture(autouse=True)
def _fixed_today(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(analytics_service, "_today", lambda: TODAY)


@pytest.fixture
def get(client: TestClient, user: User, as_user: Callable) -> Callable:
    """Call an analytics endpoint as `user` (or another one) and return the JSON."""

    def _get(endpoint: str, *, caller: User | None = None, status: int = 200, **params: object):
        response = client.get(f"{API}/{endpoint}", params=params, headers=as_user(caller or user))
        assert response.status_code == status, response.text
        return response.json()

    return _get


@pytest.fixture
def make_form(db: Session, user: User) -> Callable[..., Form]:
    """Create a form with three rating questions and one text question."""

    def _make(owner: User | None = None, title: str = "Cafe") -> Form:
        types = [QuestionType.RATING] * 3 + [QuestionType.TEXT]
        form = Form(
            user_id=(owner or user).id,
            title=title,
            status=FormStatus.PUBLISHED,
            questions=[
                Question(type=type_, label=f"Q{position}", position=position)
                for position, type_ in enumerate(types)
            ],
        )
        db.add(form)
        db.commit()
        return form

    return _make


@pytest.fixture
def form(make_form: Callable[..., Form]) -> Form:
    return make_form()


@pytest.fixture
def respond(db: Session) -> Callable[..., Response]:
    """Store a response with ratings, a text answer and optionally a sentiment."""

    def _respond(
        form: Form,
        *ratings: int,
        at: datetime = NOON,
        sentiment: SentimentStatus | SentimentLabel | None = None,
        qr_code: QRCode | None = None,
    ) -> Response:
        answers = [
            Answer(question_id=question.id, rating_value=rating)
            for question, rating in zip(form.questions[:3], ratings, strict=False)
        ]
        answers.append(Answer(question_id=form.questions[3].id, text_value="Nice"))
        response = Response(
            form_id=form.id,
            submitted_at=at,
            answers=answers,
            qr_code_id=qr_code.id if qr_code else None,
        )
        if isinstance(sentiment, SentimentLabel):
            response.sentiment = SentimentResult(
                status=SentimentStatus.COMPLETED, label=sentiment, score=0
            )
        elif sentiment is not None:
            response.sentiment = SentimentResult(status=sentiment)
        db.add(response)
        db.commit()
        return response

    return _respond


@pytest.fixture
def make_qr(db: Session) -> Callable[..., QRCode]:
    def _make(form: Form, label: str = "Table 1", scans: int = 0) -> QRCode:
        qr_code = QRCode(form_id=form.id, label=label, scan_count=scans)
        db.add(qr_code)
        db.commit()
        return qr_code

    return _make


# --- Access ---------------------------------------------------------------------------


@pytest.mark.parametrize("endpoint", ENDPOINTS)
def test_requires_authentication(raw_client: TestClient, endpoint: str) -> None:
    assert raw_client.get(f"{API}/{endpoint}").status_code == 401
    headers = {"Authorization": "Bearer nonsense"}
    assert raw_client.get(f"{API}/{endpoint}", headers=headers).status_code == 401


@pytest.mark.parametrize("endpoint", ENDPOINTS)
def test_unknown_and_foreign_forms_give_the_same_404(
    get: Callable, make_form: Callable, other_user: User, endpoint: str
) -> None:
    foreign = get(endpoint, form_id=make_form(other_user).id, status=404)
    assert foreign == get(endpoint, form_id=999_999, status=404)
    assert foreign == {"detail": "Form not found", "code": "NOT_FOUND"}


def test_users_see_only_their_own_data(
    get: Callable,
    make_form: Callable,
    respond: Callable,
    make_qr: Callable,
    user: User,
    other_user: User,
) -> None:
    mine, theirs = make_form(user, "Mine"), make_form(other_user, "Theirs")
    respond(mine, 5, sentiment=SentimentLabel.POSITIVE, qr_code=make_qr(mine, "M", 2))
    foreign_qr = make_qr(theirs, "T", 4)
    for _ in range(2):
        respond(theirs, 1, sentiment=SentimentLabel.NEGATIVE, qr_code=foreign_qr)
    respond(theirs, 1, sentiment=SentimentStatus.PENDING)

    assert get("summary") == {
        "total_responses": 1,
        "average_rating": 5.0,
        "sentiment": {"positive": 1, "neutral": 0, "negative": 0},
        "pending_sentiment": 0,
    }
    assert get("summary", caller=other_user) == {
        "total_responses": 3,
        "average_rating": 1.0,
        "sentiment": {"positive": 0, "neutral": 0, "negative": 2},
        "pending_sentiment": 1,
    }
    assert sum(point["responses"] for point in get("trends")) == 1
    assert sum(point["responses"] for point in get("trends", caller=other_user)) == 3
    assert [row["label"] for row in get("qr-codes")] == ["M"]
    assert [row["label"] for row in get("qr-codes", caller=other_user)] == ["T"]


# --- Date range -----------------------------------------------------------------------


@pytest.mark.parametrize(
    ("date_from", "date_to", "first", "last"),
    [
        (None, None, date(2026, 2, 14), TODAY),
        (date(2026, 3, 1), None, date(2026, 3, 1), TODAY),
        (date(2026, 4, 1), None, date(2026, 4, 1), date(2026, 4, 1)),
        (None, date(2026, 1, 30), date(2026, 1, 1), date(2026, 1, 30)),
        (TODAY, TODAY, TODAY, TODAY),
        (date(2024, 1, 1), date(2024, 12, 31), date(2024, 1, 1), date(2024, 12, 31)),
    ],
)
def test_date_range_defaults(
    get: Callable, date_from: date | None, date_to: date | None, first: date, last: date
) -> None:
    params = {"date_from": date_from, "date_to": date_to}
    points = get("trends", **{key: value for key, value in params.items() if value})
    assert len(points) == (last - first).days + 1
    assert (points[0]["date"], points[-1]["date"]) == (first.isoformat(), last.isoformat())


@pytest.mark.parametrize("endpoint", ENDPOINTS)
@pytest.mark.parametrize(
    ("params", "message"),
    [
        ({"date_from": "2026-03-02", "date_to": "2026-03-01"}, "must not be after"),
        ({"date_from": "2024-01-01", "date_to": "2025-01-01"}, "366 days"),
        ({"date_from": "2020-01-01"}, "366 days"),
        ({"date_to": "0001-01-01"}, "between"),
        ({"date_from": "9999-12-31"}, "between"),
    ],
)
def test_invalid_ranges_are_rejected(
    get: Callable, endpoint: str, params: dict[str, str], message: str
) -> None:
    body = get(endpoint, status=400, **params)
    assert body["code"] == "INVALID_DATE_RANGE"
    assert message in body["detail"]


@pytest.mark.parametrize("endpoint", ENDPOINTS)
@pytest.mark.parametrize("name", ["date_from", "date_to", "form_id"])
def test_malformed_parameters_give_422(get: Callable, endpoint: str, name: str) -> None:
    get(endpoint, status=422, **{name: "abc"})


def test_day_boundaries_are_utc(get: Callable, form: Form, respond: Callable) -> None:
    respond(form, 1, at=datetime(2026, 3, 9, 23, 59, 59, 999_999, tzinfo=UTC))
    respond(form, 2, at=datetime(2026, 3, 10, 0, 0, tzinfo=UTC))
    respond(form, 4, at=datetime(2026, 3, 10, 23, 59, 59, 999_999, tzinfo=UTC))
    respond(form, 5, at=datetime(2026, 3, 11, 0, 0, tzinfo=UTC))

    one_day = {"date_from": "2026-03-10", "date_to": "2026-03-10"}
    summary = get("summary", **one_day)
    assert (summary["total_responses"], summary["average_rating"]) == (2, 3.0)
    assert [(p["date"], p["responses"]) for p in get("trends", **one_day)] == [("2026-03-10", 2)]

    points = get("trends", date_from="2026-03-09", date_to="2026-03-11")
    assert [(p["responses"], p["average_rating"]) for p in points] == [(1, 1), (2, 3), (1, 5)]


def test_other_time_zones_are_converted_to_utc(
    get: Callable, form: Form, respond: Callable
) -> None:
    india = timezone(timedelta(hours=5, minutes=30))
    respond(form, 5, at=datetime(2026, 3, 11, 5, 0, tzinfo=india))  # 2026-03-10 23:30 UTC
    points = get("trends", date_from="2026-03-10", date_to="2026-03-11")
    assert [point["responses"] for point in points] == [1, 0]


@pytest.mark.parametrize("zone", ["Asia/Kolkata", "America/Los_Angeles", "Pacific/Kiritimati"])
def test_results_do_not_depend_on_the_session_time_zone(
    db: Session, user: User, form: Form, respond: Callable, zone: str
) -> None:
    # Includes the US daylight saving change on 8 March.
    for day in (7, 8, 9):
        respond(form, 5, at=datetime(2026, 3, day, 0, 0, tzinfo=UTC))
        respond(form, 5, at=datetime(2026, 3, day, 23, 59, tzinfo=UTC))
    user_id = user.id
    db.commit()
    db.execute(text(f"SET LOCAL TIME ZONE '{zone}'"))

    date_range = DateRange(date(2026, 3, 6), date(2026, 3, 10))
    points = analytics_service.get_trends(db, user_id, form_id=None, date_range=date_range)
    assert [point.date.day for point in points] == [6, 7, 8, 9, 10]
    assert [point.responses for point in points] == [0, 2, 2, 2, 0]
    summary = analytics_service.get_summary(db, user_id, form_id=None, date_range=date_range)
    assert summary.total_responses == 6


# --- Summary --------------------------------------------------------------------------


def test_summary_without_data(get: Callable) -> None:
    assert get("summary") == {
        "total_responses": 0,
        "average_rating": None,
        "sentiment": NO_SENTIMENT,
        "pending_sentiment": 0,
    }


def test_several_ratings_count_the_response_once(
    get: Callable, form: Form, respond: Callable
) -> None:
    respond(form, 5, 5, 4, sentiment=SentimentLabel.POSITIVE)
    respond(form, 1, 2, 3, sentiment=SentimentStatus.PENDING)
    respond(form, 2, sentiment=SentimentLabel.NEGATIVE)
    respond(form)

    assert get("summary") == {
        "total_responses": 4,
        "average_rating": 3.14,  # 22 / 7 rating answers, not the average of averages
        "sentiment": {"positive": 1, "neutral": 0, "negative": 1},
        "pending_sentiment": 1,
    }
    assert get("trends")[-1] == {
        "date": "2026-03-15",
        "responses": 4,
        "average_rating": 3.14,
        "positive": 1,
        "neutral": 0,
        "negative": 1,
    }


def test_average_is_null_without_ratings(get: Callable, form: Form, respond: Callable) -> None:
    respond(form)
    summary = get("summary")
    assert (summary["total_responses"], summary["average_rating"]) == (1, None)
    point = get("trends")[-1]
    assert (point["responses"], point["average_rating"]) == (1, None)


def test_only_completed_sentiment_is_counted(
    db: Session, get: Callable, form: Form, respond: Callable
) -> None:
    for label, count in zip(SentimentLabel, (3, 2, 1), strict=True):
        for _ in range(count):
            respond(form, sentiment=label)
    for status in (SentimentStatus.PENDING, SentimentStatus.FAILED, SentimentStatus.SKIPPED):
        respond(form, sentiment=status)
        # A leftover label must not be counted either.
        respond(form, sentiment=status).sentiment.label = SentimentLabel.POSITIVE
        db.commit()
    respond(form)

    summary = get("summary")
    assert summary["total_responses"] == 13
    assert summary["sentiment"] == {"positive": 3, "neutral": 2, "negative": 1}
    assert summary["pending_sentiment"] == 2
    point = get("trends")[-1]
    assert point["responses"] == 13
    assert {label: point[label] for label in NO_SENTIMENT} == summary["sentiment"]


def test_answers_of_archived_questions_count(
    db: Session, get: Callable, form: Form, respond: Callable
) -> None:
    respond(form, 5, 2)
    form.questions[1].is_archived = True
    db.commit()
    assert get("summary")["average_rating"] == 3.5
    assert get("trends")[-1]["average_rating"] == 3.5


def test_form_filter(get: Callable, make_form: Callable, respond: Callable) -> None:
    first, second = make_form(), make_form()
    respond(first, 5, sentiment=SentimentLabel.POSITIVE)
    respond(second, 1, sentiment=SentimentLabel.NEGATIVE)
    respond(second, 2)

    summary = get("summary", form_id=second.id)
    assert (summary["total_responses"], summary["average_rating"]) == (2, 1.5)
    assert summary["sentiment"] == {"positive": 0, "neutral": 0, "negative": 1}
    assert get("trends", form_id=first.id)[-1]["responses"] == 1
    assert get("summary")["total_responses"] == 3


def test_form_and_dates_are_combined(get: Callable, make_form: Callable, respond: Callable) -> None:
    first, second = make_form(), make_form()
    old = NOON - timedelta(days=40)
    respond(first, 1, at=old)
    respond(first, 5)
    respond(second, 3, at=old)
    day = old.date().isoformat()

    summary = get("summary", form_id=first.id, date_from=day, date_to=day)
    assert (summary["total_responses"], summary["average_rating"]) == (1, 1.0)
    assert get("summary")["total_responses"] == 1


# --- Trends ---------------------------------------------------------------------------


def test_trends_without_data_has_every_day(get: Callable) -> None:
    points = get("trends")
    days = [(date(2026, 2, 14) + timedelta(days=n)).isoformat() for n in range(30)]
    empty = {"responses": 0, "average_rating": None, **NO_SENTIMENT}
    assert points == [{"date": day, **empty} for day in days]


def test_trends_fills_the_gaps(get: Callable, form: Form, respond: Callable) -> None:
    respond(form, 4, 5, at=NOON - timedelta(days=3), sentiment=SentimentLabel.NEUTRAL)
    respond(form, 2, at=NOON - timedelta(days=1), sentiment=SentimentLabel.NEGATIVE)
    points = get("trends", date_from="2026-03-12")
    assert [
        (p["date"], p["responses"], p["average_rating"], p["neutral"], p["negative"])
        for p in points
    ] == [
        ("2026-03-12", 1, 4.5, 1, 0),
        ("2026-03-13", 0, None, 0, 0),
        ("2026-03-14", 1, 2.0, 0, 1),
        ("2026-03-15", 0, None, 0, 0),
    ]


# --- QR codes -------------------------------------------------------------------------


def test_qr_stats_without_data(get: Callable, form: Form) -> None:
    assert get("qr-codes") == []
    assert get("qr-codes", form_id=form.id) == []


def test_qr_stats(get: Callable, form: Form, respond: Callable, make_qr: Callable) -> None:
    door, table = make_qr(form, "Door", 3), make_qr(form, "Table", 10)
    respond(form, 5, 4, 3, qr_code=door)
    respond(form, 5, qr_code=table)
    respond(form, 5, qr_code=table)
    respond(form, 5)  # Without a QR code
    assert get("qr-codes") == [
        {
            "qr_code_id": table.id,
            "label": "Table",
            "form_title": "Cafe",
            "scans": 10,
            "responses": 2,
            "conversion_rate": 0.2,
        },
        {
            "qr_code_id": door.id,
            "label": "Door",
            "form_title": "Cafe",
            "scans": 3,
            "responses": 1,
            "conversion_rate": 0.3333,
        },
    ]


@pytest.mark.parametrize(
    ("scans", "responses", "rate"), [(0, 0, None), (0, 2, None), (5, 0, 0.0), (1, 2, 1.0)]
)
def test_conversion_rate_edges(
    get: Callable,
    form: Form,
    respond: Callable,
    make_qr: Callable,
    scans: int,
    responses: int,
    rate: float | None,
) -> None:
    qr_code = make_qr(form, scans=scans)
    for _ in range(responses):
        respond(form, qr_code=qr_code)
    [row] = get("qr-codes")
    assert (row["scans"], row["responses"], row["conversion_rate"]) == (scans, responses, rate)


def test_qr_stats_ignore_the_dates(
    get: Callable, form: Form, respond: Callable, make_qr: Callable
) -> None:
    qr_code = make_qr(form, scans=4)
    respond(form, qr_code=qr_code, at=NOON - timedelta(days=800))
    respond(form, qr_code=qr_code)
    everything = get("qr-codes")
    assert everything[0]["responses"] == 2
    assert get("qr-codes", date_from="2025-01-01", date_to="2025-01-02") == everything


def test_qr_stats_form_filter_and_order(
    get: Callable, make_form: Callable, respond: Callable, make_qr: Callable
) -> None:
    first, second = make_form(title="First"), make_form(title="Second")
    make_qr(first, "few scans", 1)
    make_qr(first, "many scans", 9)
    make_qr(first, "few scans too", 1)
    respond(second, qr_code=make_qr(second, "answered", 1))

    assert [row["label"] for row in get("qr-codes")] == [
        "answered",
        "many scans",
        "few scans",
        "few scans too",
    ]
    assert [row["form_title"] for row in get("qr-codes", form_id=first.id)] == ["First"] * 3


def test_qr_stats_are_limited(
    get: Callable, form: Form, make_qr: Callable, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(analytics_service, "MAX_QR_CODES", 2)
    for scans in (1, 3, 2):
        make_qr(form, scans=scans)
    assert [row["scans"] for row in get("qr-codes")] == [3, 2]
