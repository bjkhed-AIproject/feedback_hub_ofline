"""Response model."""

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, ForeignKey, Index, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

if TYPE_CHECKING:
    from app.models.answer import Answer
    from app.models.form import Form
    from app.models.qr_code import QRCode
    from app.models.sentiment_result import SentimentResult


class Response(Base):
    """One customer submission to a form."""

    __tablename__ = "responses"
    __table_args__ = (Index(None, "form_id", "submitted_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    form_id: Mapped[int] = mapped_column(ForeignKey("forms.id", ondelete="CASCADE"))
    qr_code_id: Mapped[int | None] = mapped_column(
        ForeignKey("qr_codes.id", ondelete="SET NULL"), index=True
    )
    customer_name: Mapped[str | None] = mapped_column(String(255))
    customer_email: Mapped[str | None] = mapped_column(String(255))
    submitted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    form: Mapped["Form"] = relationship(back_populates="responses")
    qr_code: Mapped["QRCode | None"] = relationship(back_populates="responses")
    answers: Mapped[list["Answer"]] = relationship(
        back_populates="response", cascade="all, delete-orphan", passive_deletes=True
    )
    sentiment: Mapped["SentimentResult | None"] = relationship(
        back_populates="response", cascade="all, delete-orphan", passive_deletes=True
    )
