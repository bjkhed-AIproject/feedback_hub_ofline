"""Request and response schemas for QR codes."""

from datetime import datetime
from enum import StrEnum
from typing import Annotated

from pydantic import AfterValidator, BaseModel, StringConstraints

LABEL_MAX_LENGTH = 100


class ImageFormat(StrEnum):
    """File formats a QR code can be downloaded in."""

    PNG = "png"
    SVG = "svg"


def _check_characters(value: str) -> str:
    if "\x00" in value:
        raise ValueError("Text must not contain NUL characters")
    if not any(char.isprintable() and not char.isspace() for char in value):
        raise ValueError("Text must contain at least one visible character")
    return value


QRCodeLabel = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=LABEL_MAX_LENGTH),
    AfterValidator(_check_characters),
]


class QRCodeInput(BaseModel):
    """Body of the create endpoint. The label tells codes apart, such as "Table 4"."""

    label: QRCodeLabel


class QRCodeResponse(BaseModel):
    """A QR code with the URL it encodes and its all-time totals."""

    id: int
    form_id: int
    label: str
    url: str
    scan_count: int
    response_count: int
    created_at: datetime
