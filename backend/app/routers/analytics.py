"""Analytics endpoints: /analytics/*."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.dependencies import CurrentUser, DbSession
from app.schemas.analytics import QRStats, SummaryResponse, TrendPoint
from app.services import analytics_service
from app.services.analytics_service import DateRange

router = APIRouter(prefix="/analytics", tags=["analytics"])


def get_date_range(
    date_from: Annotated[
        date | None, Query(description="First UTC day. Default: 30 days ending on date_to")
    ] = None,
    date_to: Annotated[date | None, Query(description="Last UTC day. Default: today")] = None,
) -> DateRange:
    """Read the date range from the query, at most 366 days."""
    return analytics_service.resolve_date_range(date_from, date_to)


FormFilter = Annotated[int | None, Query(description="Limit to one form. Default: all forms")]
DateRangeFilter = Annotated[DateRange, Depends(get_date_range)]


@router.get("/summary", response_model=SummaryResponse)
def get_summary(
    db: DbSession, user: CurrentUser, date_range: DateRangeFilter, form_id: FormFilter = None
) -> SummaryResponse:
    """Return totals for the date range."""
    return analytics_service.get_summary(db, user.id, form_id=form_id, date_range=date_range)


@router.get("/trends", response_model=list[TrendPoint])
def get_trends(
    db: DbSession, user: CurrentUser, date_range: DateRangeFilter, form_id: FormFilter = None
) -> list[TrendPoint]:
    """Return one point per UTC day, including days without responses."""
    return analytics_service.get_trends(db, user.id, form_id=form_id, date_range=date_range)


# The dates are validated like everywhere else, but do not affect the result.
@router.get("/qr-codes", response_model=list[QRStats], dependencies=[Depends(get_date_range)])
def get_qr_stats(db: DbSession, user: CurrentUser, form_id: FormFilter = None) -> list[QRStats]:
    """Return all-time totals per QR code, most responses first, at most 100.

    The date range is accepted but ignored, because scans have no date.
    """
    return analytics_service.get_qr_stats(db, user.id, form_id=form_id)
