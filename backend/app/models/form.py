"""Form model."""

import enum
import secrets
from typing import TYPE_CHECKING

from sqlalchemy import ForeignKey, Index, String, Text, false
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.base import TimestampMixin, pg_enum

if TYPE_CHECKING:
    from app.models.qr_code import QRCode
    from app.models.question import Question
    from app.models.response import Response
    from app.models.user import User


class FormStatus(enum.StrEnum):
    """Lifecycle of a form. Only published forms accept responses."""

    DRAFT = "draft"
    PUBLISHED = "published"
    CLOSED = "closed"


def generate_public_id() -> str:
    """Return an unguessable identifier for a form's public URL."""
    return secrets.token_urlsafe(16)


class Form(TimestampMixin, Base):
    """A feedback form owned by a user."""

    __tablename__ = "forms"
    __table_args__ = (Index(None, "user_id", "status"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    # Printed QR codes contain this value, so it must never change.
    public_id: Mapped[str] = mapped_column(String(64), unique=True, default=generate_public_id)
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text)
    status: Mapped[FormStatus] = mapped_column(
        pg_enum(FormStatus, "form_status"),
        default=FormStatus.DRAFT,
        server_default=FormStatus.DRAFT.value,
    )
    thank_you_message: Mapped[str | None] = mapped_column(Text)
    collect_contact: Mapped[bool] = mapped_column(default=False, server_default=false())

    user: Mapped["User"] = relationship(back_populates="forms")
    # Includes archived questions. There is deliberately no delete-orphan: taking a
    # question out of this list fails instead of silently deleting its answers.
    questions: Mapped[list["Question"]] = relationship(
        back_populates="form",
        cascade="all",
        passive_deletes=True,
        order_by="Question.position",
    )
    qr_codes: Mapped[list["QRCode"]] = relationship(
        back_populates="form", cascade="all, delete-orphan", passive_deletes=True
    )
    responses: Mapped[list["Response"]] = relationship(
        back_populates="form", cascade="all, delete-orphan", passive_deletes=True
    )
