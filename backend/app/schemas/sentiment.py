"""Schemas for sentiment analysis."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.models import SentimentLabel, SentimentStatus


class SentimentResponse(BaseModel):
    """Sentiment of one response. All but the status are null unless completed."""

    model_config = ConfigDict(from_attributes=True)

    status: SentimentStatus
    label: SentimentLabel | None
    score: float | None
    analyzed_at: datetime | None
