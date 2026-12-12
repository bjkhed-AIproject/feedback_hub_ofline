"""QRCode model."""

import secrets
from typing import TYPE_CHECKING

from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.base import TimestampMixin

if TYPE_CHECKING:
    from app.models.form import Form
    from app.models.response import Response


def generate_token() -> str:
    """Return an unguessable token identifying a QR code in its URL."""
    return secrets.token_urlsafe(16)


class QRCode(TimestampMixin, Base):
    """A labelled QR code for a form. Images are generated on request."""

    __tablename__ = "qr_codes"

    id: Mapped[int] = mapped_column(primary_key=True)
    form_id: Mapped[int] = mapped_column(ForeignKey("forms.id", ondelete="CASCADE"), index=True)
    label: Mapped[str] = mapped_column(String(100))
    token: Mapped[str] = mapped_column(String(64), unique=True, default=generate_token)
    scan_count: Mapped[int] = mapped_column(default=0, server_default="0")

    form: Mapped["Form"] = relationship(back_populates="qr_codes")
    # No delete cascade: responses outlive the QR code (ON DELETE SET NULL).
    responses: Mapped[list["Response"]] = relationship(
        back_populates="qr_code", passive_deletes=True
    )
