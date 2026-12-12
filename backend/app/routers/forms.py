"""Feedback form endpoints: /forms and /forms/{id}."""

from typing import Annotated

from fastapi import APIRouter, Query

from app.dependencies import CurrentUser, DbSession, Pagination
from app.models import FormStatus
from app.schemas.common import Page
from app.schemas.form import FormInput, FormListItem, FormResponse
from app.services import form_service

router = APIRouter(prefix="/forms", tags=["forms"])


@router.get("", response_model=Page[FormListItem])
def list_forms(
    db: DbSession,
    user: CurrentUser,
    pagination: Pagination,
    status: Annotated[FormStatus | None, Query()] = None,
) -> Page[FormListItem]:
    """List the user's forms, newest first."""
    return form_service.list_forms(
        db, user.id, status=status, page=pagination.page, per_page=pagination.per_page
    )


@router.post("", response_model=FormResponse, status_code=201)
def create_form(data: FormInput, db: DbSession, user: CurrentUser) -> FormResponse:
    """Create a draft form."""
    return form_service.create_form(db, user.id, data)


@router.get("/{form_id}", response_model=FormResponse)
def get_form(form_id: int, db: DbSession, user: CurrentUser) -> FormResponse:
    """Return one form with its questions."""
    return form_service.get_form(db, form_id, user.id)


@router.put("/{form_id}", response_model=FormResponse)
def update_form(form_id: int, data: FormInput, db: DbSession, user: CurrentUser) -> FormResponse:
    """Replace the form. Questions are matched by id; answered ones are never deleted."""
    return form_service.update_form(db, form_id, user.id, data)


@router.delete("/{form_id}", status_code=204)
def delete_form(form_id: int, db: DbSession, user: CurrentUser) -> None:
    """Delete the form and everything collected with it."""
    form_service.delete_form(db, form_id, user.id)


@router.post("/{form_id}/publish", response_model=FormResponse)
def publish_form(form_id: int, db: DbSession, user: CurrentUser) -> FormResponse:
    """Start accepting responses. Also reopens a closed form."""
    return form_service.publish_form(db, form_id, user.id)


@router.post("/{form_id}/close", response_model=FormResponse)
def close_form(form_id: int, db: DbSession, user: CurrentUser) -> FormResponse:
    """Stop accepting responses."""
    return form_service.close_form(db, form_id, user.id)


@router.post("/{form_id}/duplicate", response_model=FormResponse, status_code=201)
def duplicate_form(form_id: int, db: DbSession, user: CurrentUser) -> FormResponse:
    """Copy the form into a new draft without responses or QR codes."""
    return form_service.duplicate_form(db, form_id, user.id)
