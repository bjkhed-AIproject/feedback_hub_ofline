"""Question model."""

import enum
from typing import TYPE_CHECKING

from sqlalchemy import ForeignKey, Index, String, false
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.base import TimestampMixin, pg_enum

if TYPE_CHECKING:
    from app.models.answer import Answer
    from app.models.form import Form


class QuestionType(enum.StrEnum):
    """Kind of answer a question expects."""

    RATING = "rating"
    TEXT = "text"
    SINGLE_CHOICE = "single_choice"
    MULTIPLE_CHOICE = "multiple_choice"


class Question(TimestampMixin, Base):
    """A question on a form.

    Deleting a question also deletes its answers, so services must set
    is_archived instead when any answer exists.
    """

    __tablename__ = "questions"
    __table_args__ = (Index(None, "form_id", "position"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    form_id: Mapped[int] = mapped_column(ForeignKey("forms.id", ondelete="CASCADE"))
    type: Mapped[QuestionType] = mapped_column(pg_enum(QuestionType, "question_type"))
    label: Mapped[str] = mapped_column(String(500))
    # Assign a new list to change it; in-place edits are not tracked.
    options: Mapped[list[str] | None] = mapped_column(JSONB(none_as_null=True))
    is_required: Mapped[bool] = mapped_column(default=False, server_default=false())
    is_archived: Mapped[bool] = mapped_column(default=False, server_default=false())
    position: Mapped[int]

    form: Mapped["Form"] = relationship(back_populates="questions")
    answers: Mapped[list["Answer"]] = relationship(
        back_populates="question", cascade="all, delete-orphan", passive_deletes=True
    )
