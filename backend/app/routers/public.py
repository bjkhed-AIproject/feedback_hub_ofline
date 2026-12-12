"""Public, unauthenticated endpoints: /public/forms/{public_id}."""

from fastapi import APIRouter, BackgroundTasks, Request

from app.dependencies import DbSession
from app.rate_limit import SCAN_LIMIT, SUBMIT_LIMIT, limiter
from app.schemas.public import PublicForm, ScanInput, SubmitInput, SubmitResult
from app.services import public_service, sentiment_service

# shared_limit below, because limiter.limit counts per URL and would give each form its
# own allowance.
router = APIRouter(prefix="/public", tags=["public"])


@router.get("/forms/{public_id}", response_model=PublicForm)
def get_public_form(public_id: str, db: DbSession) -> PublicForm:
    """Return a published form."""
    return public_service.get_public_form(db, public_id)


@router.post("/forms/{public_id}/scan", status_code=204)
@limiter.shared_limit(SCAN_LIMIT, scope="public-scan")
def record_scan(request: Request, public_id: str, data: ScanInput, db: DbSession) -> None:
    """Count a QR code scan. An unknown `src` is ignored."""
    public_service.record_scan(db, public_id, data.src)


@router.post("/forms/{public_id}/responses", response_model=SubmitResult, status_code=201)
@limiter.shared_limit(SUBMIT_LIMIT, scope="public-submit")
def submit_response(
    request: Request,
    public_id: str,
    data: SubmitInput,
    background_tasks: BackgroundTasks,
    db: DbSession,
) -> SubmitResult:
    """Save a review, then analyze its sentiment in the background."""
    submission = public_service.submit_response(db, public_id, data)
    if submission.needs_analysis:
        background_tasks.add_task(sentiment_service.analyze_in_background, submission.response_id)
    return SubmitResult(thank_you_message=submission.thank_you_message)
