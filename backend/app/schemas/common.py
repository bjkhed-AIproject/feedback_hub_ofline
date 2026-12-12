"""Schemas shared by several modules."""

from typing import Generic, TypeVar

from pydantic import BaseModel

T = TypeVar("T")


class Page(BaseModel, Generic[T]):
    """One page of a list endpoint."""

    items: list[T]
    total: int
    page: int
    per_page: int


class ErrorResponse(BaseModel):
    """Body of every error response except 422."""

    detail: str
    code: str
