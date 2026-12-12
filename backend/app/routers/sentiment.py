"""Sentiment endpoints: /responses/{id}/sentiment."""

from fastapi import APIRouter, BackgroundTasks, Request

from app.dependencies import CurrentUser, DbSession
from app.rate_limit import limiter
from app.schemas.sentiment import SentimentResponse
from app.services import sentiment_service

# Every analysis costs money. Used with shared_limit, because limiter.limit counts per URL
# and would give each response its own allowance.
ANALYZE_LIMIT = "20/minute"

router = APIRouter(tags=["sentiment"])


@router.get("/responses/{response_id}/sentiment", response_model=SentimentResponse)
def get_sentiment(response_id: int, db: DbSession, user: CurrentUser) -> SentimentResponse:
    """Return the sentiment of one response."""
    return sentiment_service.get_sentiment(db, response_id, user.id)


@router.post(
    "/responses/{response_id}/sentiment/analyze", response_model=SentimentResponse, status_code=202
)
@limiter.shared_limit(ANALYZE_LIMIT, scope="sentiment-analyze")
def analyze_sentiment(
    request: Request,
    response_id: int,
    background_tasks: BackgroundTasks,
    db: DbSession,
    user: CurrentUser,
) -> SentimentResponse:
    """Run the analysis again in the background. Needs a response with text."""
    result = sentiment_service.request_analysis(db, response_id, user.id)
    background_tasks.add_task(sentiment_service.analyze_in_background, response_id)
    return result
