"""Response endpoints: /forms/{id}/responses and /responses/{id}."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query

from app.dependencies import CurrentUser, DbSession, Pagination
from app.models import SentimentLabel
from app.schemas.common import Page
from app.schemas.response import ResponseDetail, ResponseFilters
from app.services import response_service

router = APIRouter(tags=["responses"])


@router.get("/forms/{form_id}/responses", response_model=Page[ResponseDetail])
def list_responses(
    form_id: int,
    db: DbSession,
    user: CurrentUser,
    pagination: Pagination,
    sentiment: Annotated[SentimentLabel | None, Query()] = None,
    rating: Annotated[int | None, Query(ge=1, le=5)] = None,
    date_from: Annotated[date | None, Query()] = None,
    date_to: Annotated[date | None, Query()] = None,
    qr_code_id: Annotated[int | None, Query()] = None,
) -> Page[ResponseDetail]:
    """List the form's responses, newest first. Dates are UTC and inclusive."""
    filters = ResponseFilters(sentiment, rating, date_from, date_to, qr_code_id)
    return response_service.list_responses(
        db, form_id, user.id, filters, page=pagination.page, per_page=pagination.per_page
    )


@router.get("/responses/{response_id}", response_model=ResponseDetail)
def get_response(response_id: int, db: DbSession, user: CurrentUser) -> ResponseDetail:
    """Return one response."""
    return response_service.get_response(db, response_id, user.id)


@router.delete("/responses/{response_id}", status_code=204)
def delete_response(response_id: int, db: DbSession, user: CurrentUser) -> None:
    """Delete one response with its answers and sentiment."""
    response_service.delete_response(db, response_id, user.id)
