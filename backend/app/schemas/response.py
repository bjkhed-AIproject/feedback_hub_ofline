"""Schemas of collected responses, as their owner sees them."""

from dataclasses import dataclass
from datetime import date, datetime

from pydantic import BaseModel

from app.models import QuestionType, SentimentLabel
from app.schemas.sentiment import SentimentResponse


@dataclass(frozen=True)
class ResponseFilters:
    """Filters of the response list. Dates are UTC and inclusive."""

    sentiment: SentimentLabel | None = None
    rating: int | None = None
    date_from: date | None = None
    date_to: date | None = None
    qr_code_id: int | None = None


class AnswerDetail(BaseModel):
    """An answer together with its question, which may be archived by now."""

    question_id: int
    question_label: str
    question_type: QuestionType
    rating_value: int | None
    text_value: str | None
    selected_options: list[str] | None


class ResponseDetail(BaseModel):
    """One customer submission with its answers in question order."""

    id: int
    form_id: int
    form_title: str
    qr_code_label: str | None
    customer_name: str | None
    customer_email: str | None
    submitted_at: datetime
    answers: list[AnswerDetail]
    sentiment: SentimentResponse
