"""Business logic for QR codes.

Creating and deleting lock the form row, following the locking rule in
`form_service`. A submission holds a shared lock on the same row, so a QR code
cannot disappear between the moment the submission looks it up and its commit.
"""

import io
import re
import unicodedata
from dataclasses import dataclass
from urllib.parse import quote

import qrcode
from qrcode.constants import ERROR_CORRECT_Q
from qrcode.image.pil import PilImage
from qrcode.image.svg import SvgPathFillImage
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.exceptions import ConflictError, NotFoundError
from app.models import Form, QRCode, Response
from app.schemas.qr_code import ImageFormat, QRCodeInput, QRCodeResponse
from app.services.form_service import get_owned_form

MAX_QR_CODES_PER_FORM = 200

# Scanners need four empty modules on every side.
QUIET_ZONE_MODULES = 4
MIN_PNG_WIDTH = 1000

MEDIA_TYPES = {ImageFormat.PNG: "image/png", ImageFormat.SVG: "image/svg+xml"}

# File systems allow 255 bytes per name; this leaves room for the prefix and extension.
_FILENAME_LABEL_MAX_BYTES = 200
# Invisible joiners that Hindi and emoji need to display correctly.
_JOINERS = "\u200c\u200d"


@dataclass(frozen=True)
class QRCodeImage:
    """A rendered image and the headers it needs to be downloaded."""

    content: bytes
    media_type: str
    content_disposition: str


def build_url(public_id: str, token: str) -> str:
    """Return the URL a QR code encodes. Printed codes rely on it: never change the format."""
    return f"{settings.FRONTEND_URL.rstrip('/')}/f/{public_id}?src={token}"


def list_qr_codes(db: Session, form_id: int, user_id: int) -> list[QRCodeResponse]:
    """Return the form's QR codes, newest first."""
    form = get_owned_form(db, form_id, user_id)
    response_count = (
        select(func.count(Response.id))
        .where(Response.qr_code_id == QRCode.id)
        .correlate(QRCode)
        .scalar_subquery()
    )
    query = (
        select(QRCode, response_count)
        .where(QRCode.form_id == form.id)
        .order_by(QRCode.created_at.desc(), QRCode.id.desc())
    )
    return [_to_response(qr_code, form, count) for qr_code, count in db.execute(query)]


def create_qr_code(db: Session, form_id: int, user_id: int, data: QRCodeInput) -> QRCodeResponse:
    """Add a QR code to the form, whatever the form's status. Labels may repeat."""
    # The lock also keeps simultaneous requests from passing the limit together.
    form = get_owned_form(db, form_id, user_id, for_update=True)
    existing = db.scalar(select(func.count(QRCode.id)).where(QRCode.form_id == form.id)) or 0
    if existing >= MAX_QR_CODES_PER_FORM:
        raise ConflictError(
            f"A form can have at most {MAX_QR_CODES_PER_FORM} QR codes", "QR_CODE_LIMIT_REACHED"
        )
    qr_code = QRCode(form_id=form.id, label=data.label)
    db.add(qr_code)
    db.flush()
    result = _to_response(qr_code, form, 0)
    db.commit()
    return result


def delete_qr_code(db: Session, qr_code_id: int, user_id: int) -> None:
    """Delete the QR code. The database keeps its responses and clears their qr_code_id."""
    _get_owned_qr_code(db, qr_code_id, user_id, lock_form=True)
    deleted_id = db.scalar(delete(QRCode).where(QRCode.id == qr_code_id).returning(QRCode.id))
    if deleted_id is None:
        # Another request deleted it while this one waited for the lock.
        raise NotFoundError("QR code")
    db.commit()


def get_qr_code_image(
    db: Session, qr_code_id: int, user_id: int, image_format: ImageFormat
) -> QRCodeImage:
    """Render the QR code as a print-quality image. Nothing is stored."""
    qr_code, form = _get_owned_qr_code(db, qr_code_id, user_id)
    return QRCodeImage(
        content=render_image(build_url(form.public_id, qr_code.token), image_format),
        media_type=MEDIA_TYPES[image_format],
        content_disposition=build_content_disposition(qr_code.label, qr_code.id, image_format),
    )


def render_image(url: str, image_format: ImageFormat) -> bytes:
    """Draw the URL as a black on white QR code, including the quiet zone."""
    # Level Q survives about 25% damage, such as stains and scratches on a printed code.
    code = qrcode.QRCode(error_correction=ERROR_CORRECT_Q, border=QUIET_ZONE_MODULES)
    code.add_data(url)
    code.make(fit=True)

    buffer = io.BytesIO()
    if image_format is ImageFormat.SVG:
        code.make_image(image_factory=SvgPathFillImage).save(buffer)
    else:
        # Whole pixels per module keep the edges sharp, so round up past the minimum.
        width_in_modules = code.modules_count + 2 * QUIET_ZONE_MODULES
        code.box_size = -(-MIN_PNG_WIDTH // width_in_modules)
        code.make_image(image_factory=PilImage).save(buffer)
    return buffer.getvalue()


def build_content_disposition(label: str, qr_code_id: int, image_format: ImageFormat) -> str:
    """Return a download header named after the label, safe for any label.

    `filename` is plain ASCII. `filename*` (RFC 6266) keeps the original script and
    is what current browsers use.
    """
    ascii_label = unicodedata.normalize("NFKD", label).encode("ascii", "ignore").decode()
    ascii_label = re.sub(r"[^A-Za-z0-9]+", "-", ascii_label).strip("-") or str(qr_code_id)

    # Drop control and formatting characters, such as those that reverse text
    # direction and can disguise an extension, and characters Windows forbids.
    visible = "".join(char if char.isprintable() or char in _JOINERS else " " for char in label)
    visible = " ".join(re.sub(r'[\\/:*?"<>|]', " ", visible).split())
    visible = visible.encode()[:_FILENAME_LABEL_MAX_BYTES].decode("utf-8", "ignore").strip()
    full_name = f"qr-{visible or qr_code_id}.{image_format}"

    return (
        f'attachment; filename="qr-{ascii_label}.{image_format}"; '
        f"filename*=UTF-8''{quote(full_name, safe='')}"
    )


def _get_owned_qr_code(
    db: Session, qr_code_id: int, user_id: int, *, lock_form: bool = False
) -> tuple[QRCode, Form]:
    """Return the QR code and its form, or raise NotFoundError if the user does not own it."""
    qr_code = db.scalar(select(QRCode).where(QRCode.id == qr_code_id))
    if qr_code is None:
        raise NotFoundError("QR code")
    try:
        form = get_owned_form(db, qr_code.form_id, user_id, for_update=lock_form)
    except NotFoundError:
        # Same answer as for a missing QR code, so ids reveal nothing.
        raise NotFoundError("QR code") from None
    return qr_code, form


def _to_response(qr_code: QRCode, form: Form, response_count: int) -> QRCodeResponse:
    return QRCodeResponse(
        id=qr_code.id,
        form_id=qr_code.form_id,
        label=qr_code.label,
        url=build_url(form.public_id, qr_code.token),
        scan_count=qr_code.scan_count,
        response_count=response_count,
        created_at=qr_code.created_at,
    )
