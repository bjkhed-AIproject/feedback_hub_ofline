"""Schemas of the public form page. Nothing here may reveal the owner or the form's id."""

from pydantic import BaseModel, Field, StrictInt, field_validator

from app.schemas.form import MAX_OPTIONS, MAX_QUESTIONS, QuestionResponse

# Real tokens are about 22 characters; longer values are only cut off at abuse.
MAX_SRC_LENGTH = 200


class PublicForm(BaseModel):
    """A published form as its customers see it."""

    public_id: str
    title: str
    description: str | None
    thank_you_message: str | None
    collect_contact: bool
    questions: list[QuestionResponse]


class ScanInput(BaseModel):
    """Body of the scan endpoint. `src` is the token in the QR code's URL."""

    src: str | None = None

    @field_validator("src")
    @classmethod
    def _drop_oversized_src(cls, value: str | None) -> str | None:
        """Treat a source too long to be real as unknown: ignored, never an error."""
        return value if value is None or len(value) <= MAX_SRC_LENGTH else None


class AnswerInput(BaseModel):
    """The answer to one question. Only the value that fits the question's type may be set.

    Rules that depend on the question, including the rating range and the text length,
    are checked by the service, which can name the question in its error message.
    """

    question_id: StrictInt
    rating_value: StrictInt | None = None
    text_value: str | None = None
    selected_options: list[str] | None = Field(default=None, max_length=MAX_OPTIONS)


class SubmitInput(BaseModel):
    """A customer's submission.

    The service checks the contact details, because forms that do not collect them
    must ignore them, even if they are invalid.
    """

    src: str | None = None

    @field_validator("src")
    @classmethod
    def _drop_oversized_src(cls, value: str | None) -> str | None:
        """Treat a source too long to be real as unknown: ignored, never an error."""
        return value if value is None or len(value) <= MAX_SRC_LENGTH else None

    customer_name: str | None = None
    customer_email: str | None = None
    answers: list[AnswerInput] = Field(max_length=MAX_QUESTIONS)


class SubmitResult(BaseModel):
    """Shown to the customer after submitting."""

    thank_you_message: str | None
