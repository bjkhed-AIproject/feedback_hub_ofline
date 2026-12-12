"""Business logic for the responses that an owner has collected."""

from datetime import UTC, datetime, time

from sqlalchemy import ColumnElement, delete, func, select
from sqlalchemy.orm import Session, joinedload, selectinload
from sqlalchemy.orm.interfaces import ORMOption

from app.exceptions import BadRequestError, NotFoundError
from app.models import Answer, Form, Response, SentimentResult, SentimentStatus
from app.schemas.common import Page
from app.schemas.response import AnswerDetail, ResponseDetail, ResponseFilters
from app.schemas.sentiment import SentimentResponse
from app.services.form_service import get_owned_form


def list_responses(
    db: Session,
    form_id: int,
    user_id: int,
    filters: ResponseFilters,
    *,
    page: int,
    per_page: int,
) -> Page[ResponseDetail]:
    """Return one page of the form's responses, newest first."""
    form = get_owned_form(db, form_id, user_id)
    conditions = [Response.form_id == form.id, *_filter_conditions(filters)]
    query = (
        select(Response)
        .where(*conditions)
        .options(*_details())
        .order_by(Response.submitted_at.desc(), Response.id.desc())
        .offset((page - 1) * per_page)
        .limit(per_page)
    )
    return Page(
        items=[_to_detail(response) for response in db.scalars(query)],
        total=db.scalar(select(func.count(Response.id)).where(*conditions)) or 0,
        page=page,
        per_page=per_page,
    )


def get_response(db: Session, response_id: int, user_id: int) -> ResponseDetail:
    """Return a response to one of the user's forms, or raise NotFoundError."""
    response = db.scalar(
        select(Response)
        .join(Response.form)
        .where(Response.id == response_id, Form.user_id == user_id)
        .options(*_details())
    )
    if response is None:
        raise NotFoundError("Response")
    return _to_detail(response)


def delete_response(db: Session, response_id: int, user_id: int) -> None:
    """Delete a response with its answers and sentiment, or raise NotFoundError."""
    owned_forms = select(Form.id).where(Form.user_id == user_id)
    deleted_id = db.scalar(
        delete(Response)
        .where(Response.id == response_id, Response.form_id.in_(owned_forms))
        .returning(Response.id)
        .execution_options(synchronize_session=False)
    )
    if deleted_id is None:
        raise NotFoundError("Response")
    db.commit()


def _filter_conditions(filters: ResponseFilters) -> list[ColumnElement[bool]]:
    """Translate the filters to SQL. EXISTS keeps responses with several matches unique."""
    if filters.date_from and filters.date_to and filters.date_from > filters.date_to:
        raise BadRequestError("date_from must not be after date_to", "INVALID_DATE_RANGE")

    conditions: list[ColumnElement[bool]] = []
    if filters.sentiment is not None:
        conditions.append(
            Response.sentiment.has(
                (SentimentResult.status == SentimentStatus.COMPLETED)
                & (SentimentResult.label == filters.sentiment)
            )
        )
    if filters.rating is not None:
        conditions.append(Response.answers.any(Answer.rating_value == filters.rating))
    if filters.date_from is not None:
        start = datetime.combine(filters.date_from, time.min, UTC)
        conditions.append(Response.submitted_at >= start)
    if filters.date_to is not None:
        # PostgreSQL stores microseconds too, so this is the last instant of the day.
        end = datetime.combine(filters.date_to, time.max, UTC)
        conditions.append(Response.submitted_at <= end)
    if filters.qr_code_id is not None:
        conditions.append(Response.qr_code_id == filters.qr_code_id)
    return conditions


def _details() -> tuple[ORMOption, ...]:
    """Load everything _to_detail needs in a fixed number of queries."""
    return (
        joinedload(Response.form),
        joinedload(Response.qr_code),
        joinedload(Response.sentiment),
        selectinload(Response.answers).joinedload(Answer.question),
    )


def _to_detail(response: Response) -> ResponseDetail:
    answers = sorted(
        response.answers, key=lambda answer: (answer.question.position, answer.question_id)
    )
    # Every submission creates this row; a response without one was never analyzed.
    sentiment = response.sentiment or SentimentResult(status=SentimentStatus.SKIPPED)
    return ResponseDetail(
        id=response.id,
        form_id=response.form_id,
        form_title=response.form.title,
        qr_code_label=response.qr_code.label if response.qr_code else None,
        customer_name=response.customer_name,
        customer_email=response.customer_email,
        submitted_at=response.submitted_at,
        answers=[
            AnswerDetail(
                question_id=answer.question_id,
                question_label=answer.question.label,
                question_type=answer.question.type,
                rating_value=answer.rating_value,
                text_value=answer.text_value,
                selected_options=answer.selected_options,
            )
            for answer in answers
        ],
        sentiment=SentimentResponse.model_validate(sentiment),
    )
