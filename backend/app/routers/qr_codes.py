"""QR code endpoints: /forms/{id}/qr-codes and /qr-codes/{id}."""

from typing import Annotated

from fastapi import APIRouter, Query, Response

from app.dependencies import CurrentUser, DbSession
from app.schemas.qr_code import ImageFormat, QRCodeInput, QRCodeResponse
from app.services import qr_code_service

router = APIRouter(tags=["qr-codes"])


@router.get("/forms/{form_id}/qr-codes", response_model=list[QRCodeResponse])
def list_qr_codes(form_id: int, db: DbSession, user: CurrentUser) -> list[QRCodeResponse]:
    """List the form's QR codes, newest first."""
    return qr_code_service.list_qr_codes(db, form_id, user.id)


@router.post("/forms/{form_id}/qr-codes", response_model=QRCodeResponse, status_code=201)
def create_qr_code(
    form_id: int, data: QRCodeInput, db: DbSession, user: CurrentUser
) -> QRCodeResponse:
    """Create a QR code for the form."""
    return qr_code_service.create_qr_code(db, form_id, user.id, data)


@router.get(
    "/qr-codes/{qr_code_id}/image",
    response_class=Response,
    responses={
        200: {
            "description": "The image as a file download",
            "content": {
                media_type: {"schema": {"type": "string", "format": "binary"}}
                for media_type in qr_code_service.MEDIA_TYPES.values()
            },
        }
    },
)
def download_qr_code_image(
    qr_code_id: int,
    db: DbSession,
    user: CurrentUser,
    image_format: Annotated[ImageFormat, Query(alias="format")] = ImageFormat.PNG,
) -> Response:
    """Download the QR code as a print-quality PNG or a scalable SVG."""
    image = qr_code_service.get_qr_code_image(db, qr_code_id, user.id, image_format)
    return Response(
        content=image.content,
        media_type=image.media_type,
        headers={
            "Content-Disposition": image.content_disposition,
            "Cache-Control": "private",
        },
    )


@router.delete("/qr-codes/{qr_code_id}", status_code=204)
def delete_qr_code(qr_code_id: int, db: DbSession, user: CurrentUser) -> None:
    """Delete the QR code. Its responses are kept."""
    qr_code_service.delete_qr_code(db, qr_code_id, user.id)
