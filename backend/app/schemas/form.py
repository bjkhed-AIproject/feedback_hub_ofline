"""Request and response schemas for feedback forms and their questions."""

from datetime import datetime
from typing import Annotated, Self

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    ValidationInfo,
    field_validator,
    model_validator,
)

from app.models.form import FormStatus
from app.models.question import QuestionType

TITLE_MAX_LENGTH = 200
LABEL_MAX_LENGTH = 500
OPTION_MAX_LENGTH = 200
LONG_TEXT_MAX_LENGTH = 2000
MIN_OPTIONS = 2
MAX_OPTIONS = 20
MAX_QUESTIONS = 50

CHOICE_TYPES = frozenset({QuestionType.SINGLE_CHOICE, QuestionType.MULTIPLE_CHOICE})


def _reject_nul(value: str) -> str:
    """PostgreSQL cannot store NUL characters."""
    if "\x00" in value:
        raise ValueError("Text must not contain NUL characters")
    return value


def _blank_to_none(value: str | None) -> str | None:
    return value or None


Title = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=TITLE_MAX_LENGTH),
    AfterValidator(_reject_nul),
]
Label = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=LABEL_MAX_LENGTH),
    AfterValidator(_reject_nul),
]
OptionText = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=OPTION_MAX_LENGTH),
    AfterValidator(_reject_nul),
]
LongText = Annotated[
    str,
    StringConstraints(strip_whitespace=True, max_length=LONG_TEXT_MAX_LENGTH),
    AfterValidator(_reject_nul),
]
OptionalLongText = Annotated[LongText | None, AfterValidator(_blank_to_none)]


class QuestionInput(BaseModel):
    """A question as sent by the form builder. Its place in the array is its position."""

    id: int | None = None
    # Must stay above options, whose validator reads it.
    type: QuestionType
    label: Label
    options: list[OptionText] | None = None
    is_required: bool = False

    @field_validator("options", mode="before")
    @classmethod
    def _drop_options_of_other_types(cls, value: object, info: ValidationInfo) -> object:
        """Turn options into null on rating and text questions, whatever they contain."""
        question_type = info.data.get("type")
        if question_type is not None and question_type not in CHOICE_TYPES:
            return None
        return value

    @model_validator(mode="after")
    def _check_options(self) -> Self:
        """Require 2-20 unique options on choice questions."""
        if self.type in CHOICE_TYPES:
            options = self.options or []
            if not MIN_OPTIONS <= len(options) <= MAX_OPTIONS:
                raise ValueError(f"Choice questions need {MIN_OPTIONS}-{MAX_OPTIONS} options")
            if len(set(options)) != len(options):
                raise ValueError("Options must be unique")
        return self


class FormInput(BaseModel):
    """Body of both create and update. An update replaces every field.

    `questions` has no default, so leaving it out by mistake cannot remove them all.
    """

    title: Title
    description: OptionalLongText = None
    thank_you_message: OptionalLongText = None
    collect_contact: bool = False
    questions: list[QuestionInput] = Field(max_length=MAX_QUESTIONS)


class QuestionResponse(BaseModel):
    """A question that is not archived."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    type: QuestionType
    label: str
    options: list[str] | None
    is_required: bool
    position: int


class FormListItem(BaseModel):
    """A form in the list of forms."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    public_id: str
    title: str
    status: FormStatus
    response_count: int
    created_at: datetime


class FormResponse(BaseModel):
    """A form with its questions in order, archived ones left out."""

    id: int
    public_id: str
    title: str
    description: str | None
    status: FormStatus
    thank_you_message: str | None
    collect_contact: bool
    response_count: int
    questions: list[QuestionResponse]
    created_at: datetime
    updated_at: datetime
