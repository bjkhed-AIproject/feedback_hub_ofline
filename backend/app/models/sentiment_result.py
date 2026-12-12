"""SentimentResult model."""

import enum
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.base import pg_enum

if TYPE_CHECKING:
    from app.models.response import Response


class SentimentStatus(enum.StrEnum):
    """Progress of the analysis. Skipped means the response has no text."""

    PENDING = "pending"
    COMPLETED = "completed"
    FAILED = "failed"
    SKIPPED = "skipped"


class SentimentLabel(enum.StrEnum):
    """Overall sentiment of a response."""

    POSITIVE = "positive"
    NEUTRAL = "neutral"
    NEGATIVE = "negative"


class SentimentResult(Base):
    """AI sentiment analysis of one response."""

    __tablename__ = "sentiment_results"
    __table_args__ = (
        CheckConstraint("score BETWEEN -1 AND 1", name="score_range"),
        Index(None, "status", "label"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    response_id: Mapped[int] = mapped_column(
        ForeignKey("responses.id", ondelete="CASCADE"), unique=True
    )
    status: Mapped[SentimentStatus] = mapped_column(
        pg_enum(SentimentStatus, "sentiment_status"),
        default=SentimentStatus.PENDING,
        server_default=SentimentStatus.PENDING.value,
    )
    label: Mapped[SentimentLabel | None] = mapped_column(pg_enum(SentimentLabel, "sentiment_label"))
    score: Mapped[float | None]
    model: Mapped[str | None] = mapped_column(String(100))
    error: Mapped[str | None] = mapped_column(String(500))
    analyzed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    response: Mapped["Response"] = relationship(back_populates="sentiment")
