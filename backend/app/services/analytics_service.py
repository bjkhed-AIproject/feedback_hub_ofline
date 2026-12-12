"""Analytics over the responses of a user's forms. Every day is a UTC day.

Responses are joined to their answers only to average ratings, never to count
responses, so a response with several ratings is counted once.
"""

from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta

from sqlalchemy import CTE, ColumnElement, Date, Numeric, case, cast, func, select
from sqlalchemy.orm import Session

from app.exceptions import BadRequestError
from app.models import (
    Answer,
    Form,
    QRCode,
    Response,
    SentimentLabel,
    SentimentResult,
    SentimentStatus,
)
from app.schemas.analytics import QRStats, SentimentCounts, SummaryResponse, TrendPoint
from app.services.form_service import get_owned_form

DEFAULT_RANGE_DAYS = 30
MAX_RANGE_DAYS = 366
MAX_QR_CODES = 100
# Keeps date arithmetic away from the limits of the date type.
EARLIEST_DATE = date(2000, 1, 1)
LATEST_DATE = date(2100, 12, 31)


@dataclass(frozen=True)
class DateRange:
    """Whole UTC days, both ends included."""

    first: date
    last: date

    @property
    def days(self) -> int:
        """Number of days in the range."""
        return (self.last - self.first).days + 1

    @property
    def start(self) -> datetime:
        """First moment of the range."""
        return datetime.combine(self.first, time.min, UTC)

    @property
    def end(self) -> datetime:
        """First moment after the range."""
        return datetime.combine(self.last + timedelta(days=1), time.min, UTC)


def resolve_date_range(date_from: date | None, date_to: date | None) -> DateRange:
    """Fill in missing dates and check the range, or raise BadRequestError.

    Without date_to the range ends today, or on date_from if that is in the future.
    Without date_from it covers the 30 days that end on date_to.
    """
    for value in (date_from, date_to):
        if value is not None and not EARLIEST_DATE <= value <= LATEST_DATE:
            raise BadRequestError(
                f"Dates must be between {EARLIEST_DATE} and {LATEST_DATE}", "INVALID_DATE_RANGE"
            )
    if date_to is None:
        today = _today()
        date_to = today if date_from is None else max(today, date_from)
    if date_from is None:
        date_from = date_to - timedelta(days=DEFAULT_RANGE_DAYS - 1)

    if date_from > date_to:
        raise BadRequestError("date_from must not be after date_to", "INVALID_DATE_RANGE")
    date_range = DateRange(date_from, date_to)
    if date_range.days > MAX_RANGE_DAYS:
        raise BadRequestError(
            f"The date range must not be longer than {MAX_RANGE_DAYS} days", "INVALID_DATE_RANGE"
        )
    return date_range


def get_summary(
    db: Session, user_id: int, *, form_id: int | None, date_range: DateRange
) -> SummaryResponse:
    """Return totals for one form, or for all of the user's forms."""
    _check_form(db, form_id, user_id)
    matching = _matching_responses(user_id, form_id, date_range)
    average_rating = (
        select(_average_rating())
        .join(matching, matching.c.id == Answer.response_id)
        .scalar_subquery()
    )
    row = db.execute(
        select(
            func.count(matching.c.id).label("total_responses"),
            average_rating.label("average_rating"),
            *_label_counts(),
            func.count(SentimentResult.id)
            .filter(SentimentResult.status == SentimentStatus.PENDING)
            .label("pending"),
        )
        .select_from(matching)
        .outerjoin(SentimentResult, SentimentResult.response_id == matching.c.id)
    ).one()
    return SummaryResponse(
        total_responses=row.total_responses,
        average_rating=row.average_rating,
        sentiment=SentimentCounts(
            positive=row.positive, neutral=row.neutral, negative=row.negative
        ),
        pending_sentiment=row.pending,
    )


def get_trends(
    db: Session, user_id: int, *, form_id: int | None, date_range: DateRange
) -> list[TrendPoint]:
    """Return one point per day in order, including days without responses."""
    _check_form(db, form_id, user_id)
    matching = _matching_responses(user_id, form_id, date_range)
    counts = (
        select(matching.c.day, func.count(matching.c.id).label("responses"), *_label_counts())
        .outerjoin(SentimentResult, SentimentResult.response_id == matching.c.id)
        .group_by(matching.c.day)
        .cte("counts")
    )
    ratings = (
        select(matching.c.day, _average_rating().label("average_rating"))
        .join(Answer, Answer.response_id == matching.c.id)
        .group_by(matching.c.day)
        .cte("ratings")
    )
    # A series of integers, because a series of timestamps would depend on the
    # time zone of the database session.
    offset = func.generate_series(0, date_range.days - 1).column_valued("day_offset")
    days = select((cast(date_range.first, Date) + offset).label("day")).cte("days")

    query = (
        select(
            days.c.day.label("date"),
            func.coalesce(counts.c.responses, 0).label("responses"),
            ratings.c.average_rating,
            func.coalesce(counts.c.positive, 0).label("positive"),
            func.coalesce(counts.c.neutral, 0).label("neutral"),
            func.coalesce(counts.c.negative, 0).label("negative"),
        )
        .select_from(days)
        .outerjoin(counts, counts.c.day == days.c.day)
        .outerjoin(ratings, ratings.c.day == days.c.day)
        .order_by(days.c.day)
    )
    return [TrendPoint.model_validate(row) for row in db.execute(query)]


def get_qr_stats(db: Session, user_id: int, *, form_id: int | None) -> list[QRStats]:
    """Return all-time totals for the 100 QR codes with the most responses.

    There is no date range, because scans are stored only as an all-time total.
    """
    _check_form(db, form_id, user_id)
    responses = func.count(Response.id)
    # LEAST ignores nulls, so it alone would turn "no scans" into a rate of 1.
    conversion_rate = case(
        (
            QRCode.scan_count > 0,
            func.round(func.least(cast(responses, Numeric) / QRCode.scan_count, 1), 4),
        ),
        else_=None,
    )
    query = (
        select(
            QRCode.id.label("qr_code_id"),
            QRCode.label,
            Form.title.label("form_title"),
            QRCode.scan_count.label("scans"),
            responses.label("responses"),
            conversion_rate.label("conversion_rate"),
        )
        .join(Form, Form.id == QRCode.form_id)
        .outerjoin(Response, Response.qr_code_id == QRCode.id)
        .where(*_owned_forms(user_id, form_id))
        .group_by(QRCode.id, Form.id)
        .order_by(responses.desc(), QRCode.scan_count.desc(), QRCode.id)
        .limit(MAX_QR_CODES)
    )
    return [QRStats.model_validate(row) for row in db.execute(query)]


def _today() -> date:
    return datetime.now(UTC).date()


def _check_form(db: Session, form_id: int | None, user_id: int) -> None:
    """Raise NotFoundError if a form is given that the user does not own."""
    if form_id is not None:
        get_owned_form(db, form_id, user_id)


def _owned_forms(user_id: int, form_id: int | None) -> list[ColumnElement[bool]]:
    conditions = [Form.user_id == user_id]
    if form_id is not None:
        conditions.append(Form.id == form_id)
    return conditions


def _matching_responses(user_id: int, form_id: int | None, date_range: DateRange) -> CTE:
    """One row per response in the range, with the UTC day it was submitted on."""
    return (
        select(Response.id, cast(func.timezone("UTC", Response.submitted_at), Date).label("day"))
        .join(Form, Form.id == Response.form_id)
        # Compare the bare column, so that the (form_id, submitted_at) index is used.
        .where(
            *_owned_forms(user_id, form_id),
            Response.submitted_at >= date_range.start,
            Response.submitted_at < date_range.end,
        )
        .cte("matching")
    )


def _average_rating() -> ColumnElement[float | None]:
    """Average over all rating answers. Other answers have no rating_value, so are ignored."""
    return func.round(func.avg(Answer.rating_value), 2)


def _label_counts() -> list[ColumnElement[int]]:
    """One count per sentiment label, named after it. Counts completed results only."""
    return [
        func.count(SentimentResult.id)
        .filter(
            SentimentResult.status == SentimentStatus.COMPLETED,
            SentimentResult.label == label,
        )
        .label(label.value)
        for label in SentimentLabel
    ]
