"""Response schemas for analytics."""

import datetime as dt

from pydantic import BaseModel, ConfigDict


class SentimentCounts(BaseModel):
    """Number of responses per sentiment label. Only completed analyses count."""

    positive: int
    neutral: int
    negative: int


class SummaryResponse(BaseModel):
    """Totals for the date range.

    `average_rating` is the average over all rating answers, not over responses: a
    response with three ratings weighs three times as much as one with a single
    rating. It is null when there are no ratings.
    """

    total_responses: int
    average_rating: float | None
    sentiment: SentimentCounts
    pending_sentiment: int


class TrendPoint(BaseModel):
    """Totals for one UTC day, with `average_rating` as in the summary."""

    model_config = ConfigDict(from_attributes=True)

    date: dt.date
    responses: int
    average_rating: float | None
    positive: int
    neutral: int
    negative: int


class QRStats(BaseModel):
    """All-time totals for one QR code.

    `conversion_rate` is responses / scans as a fraction from 0 to 1, or null without
    scans. It is capped at 1, because scans are undercounted when a browser blocks the
    call that records them; `scans` and `responses` are never adjusted.
    """

    model_config = ConfigDict(from_attributes=True)

    qr_code_id: int
    label: str
    form_title: str
    scans: int
    responses: int
    conversion_rate: float | None
