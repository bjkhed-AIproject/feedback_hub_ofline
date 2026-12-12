"""Business logic of the public form page: showing a form, counting scans, saving reviews."""

from dataclasses import dataclass

from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.exceptions import BadRequestError, NotFoundError
from app.models import (
    Answer,
    Form,
    FormStatus,
    QRCode,
    Question,
    QuestionType,
    Response,
    SentimentResult,
    SentimentStatus,
)
from app.schemas.form import QuestionResponse
from app.schemas.public import AnswerInput, PublicForm, SubmitInput
from app.services import form_service

TEXT_MAX_LENGTH = 2000
CONTACT_MAX_LENGTH = 255
MIN_RATING = 1
MAX_RATING = 5

_EMAIL = TypeAdapter(EmailStr)

_VALUE_FIELDS = {
    QuestionType.RATING: "rating_value",
    QuestionType.TEXT: "text_value",
    QuestionType.SINGLE_CHOICE: "selected_options",
    QuestionType.MULTIPLE_CHOICE: "selected_options",
}


@dataclass(frozen=True)
class Submission:
    """A saved review: what to tell the customer, and whether it has text to analyze."""

    response_id: int
    thank_you_message: str | None
    needs_analysis: bool


def get_public_form(db: Session, public_id: str) -> PublicForm:
    """Return a published form with its active questions, or raise NotFoundError."""
    form = db.scalar(
        select(Form).where(Form.public_id == public_id, Form.status == FormStatus.PUBLISHED)
    )
    if form is None:
        raise NotFoundError("Form")
    return PublicForm(
        public_id=form.public_id,
        title=form.title,
        description=form.description,
        thank_you_message=form.thank_you_message,
        collect_contact=form.collect_contact,
        questions=[
            QuestionResponse.model_validate(question)
            for question in form_service.get_active_questions(db, form.id)
        ],
    )


def record_scan(db: Session, public_id: str, src: str | None) -> None:
    """Count a scan of one of the form's QR codes. An unknown `src` counts nothing."""
    form_id = db.scalar(
        select(Form.id).where(Form.public_id == public_id, Form.status == FormStatus.PUBLISHED)
    )
    if form_id is None:
        raise NotFoundError("Form")
    if not src or not _is_storable(src):
        return
    db.execute(
        update(QRCode)
        .where(QRCode.token == src, QRCode.form_id == form_id)
        # updated_at is set to itself, because a scan does not edit the QR code.
        .values(scan_count=QRCode.scan_count + 1, updated_at=QRCode.updated_at)
        .execution_options(synchronize_session=False)
    )
    db.commit()


def submit_response(db: Session, public_id: str, data: SubmitInput) -> Submission:
    """Validate and save a review with its sentiment row, in one transaction.

    The form stays locked FOR SHARE until the commit, and its questions are read only
    after the lock is held. See the locking rule in form_service.
    """
    form = db.scalar(
        select(Form)
        .where(Form.public_id == public_id, Form.status == FormStatus.PUBLISHED)
        .with_for_update(read=True)
        .execution_options(populate_existing=True)
    )
    if form is None:
        raise NotFoundError("Form")

    answers = _build_answers(form_service.get_active_questions(db, form.id), data.answers)
    name = email = None
    if form.collect_contact:
        name = _clean_name(data.customer_name)
        email = _clean_email(data.customer_email)

    needs_analysis = any(answer.text_value for answer in answers)
    status = SentimentStatus.PENDING if needs_analysis else SentimentStatus.SKIPPED
    response = Response(
        form_id=form.id,
        qr_code_id=_find_qr_code_id(db, form.id, data.src),
        customer_name=name,
        customer_email=email,
        answers=answers,
        sentiment=SentimentResult(status=status),
    )
    db.add(response)
    db.flush()
    # Read before the commit, which expires the objects and would start a new transaction.
    submission = Submission(response.id, form.thank_you_message, needs_analysis)
    db.commit()
    return submission


def _is_storable(text: str) -> bool:
    """Whether PostgreSQL accepts the text: no NUL characters and no lone surrogates."""
    try:
        return b"\x00" not in text.encode("utf-8")
    except UnicodeEncodeError:
        return False


def _find_qr_code_id(db: Session, form_id: int, src: str | None) -> int | None:
    """Return the form's QR code with this token, or None if there is none."""
    if not src or not _is_storable(src):
        return None
    # FOR KEY SHARE: the QR code cannot be deleted before this response is saved,
    # while scans can still be counted.
    return db.scalar(
        select(QRCode.id)
        .where(QRCode.token == src, QRCode.form_id == form_id)
        .with_for_update(read=True, key_share=True)
    )


def _build_answers(questions: list[Question], items: list[AnswerInput]) -> list[Answer]:
    """Check the submitted answers against the form's questions. Unanswered ones are left out."""
    by_id = {question.id: question for question in questions}
    seen: set[int] = set()
    answers: list[Answer] = []
    for item in items:
        question = by_id.get(item.question_id)
        if question is None:
            raise BadRequestError(
                "The form has changed since it was opened. Reload the page and try again.",
                "UNKNOWN_QUESTION",
            )
        if question.id in seen:
            raise BadRequestError(
                f'"{question.label}" was answered more than once', "DUPLICATE_ANSWER"
            )
        seen.add(question.id)
        answer = _build_answer(question, item)
        if answer is not None:
            answers.append(answer)

    answered = {answer.question_id for answer in answers}
    for question in questions:
        if question.is_required and question.id not in answered:
            raise BadRequestError(f'"{question.label}" is required', "ANSWER_REQUIRED")
    if not answers:
        raise BadRequestError("Answer at least one question", "EMPTY_SUBMISSION")
    return answers


def _build_answer(question: Question, item: AnswerInput) -> Answer | None:
    """Return the validated answer, or None if the customer left the question open."""
    expected = _VALUE_FIELDS[question.type]
    for field in set(_VALUE_FIELDS.values()) - {expected}:
        if getattr(item, field) is not None:
            raise _invalid(question, "has an answer of the wrong type")

    if question.type == QuestionType.RATING:
        rating = item.rating_value
        if rating is None:
            return None
        if not MIN_RATING <= rating <= MAX_RATING:
            raise _invalid(question, f"needs a rating from {MIN_RATING} to {MAX_RATING}")
        return Answer(question_id=question.id, rating_value=rating)

    if question.type == QuestionType.TEXT:
        text = (item.text_value or "").strip()
        if not text:
            return None
        if len(text) > TEXT_MAX_LENGTH:
            raise _invalid(question, f"can have at most {TEXT_MAX_LENGTH} characters")
        if not _is_storable(text):
            raise _invalid(question, "contains an invalid character")
        return Answer(question_id=question.id, text_value=text)

    selected = item.selected_options
    if not selected:
        return None
    if question.type == QuestionType.SINGLE_CHOICE and len(selected) != 1:
        raise _invalid(question, "accepts only one option")
    if len(set(selected)) != len(selected):
        raise _invalid(question, "has an option selected more than once")
    if not set(selected) <= set(question.options or []):
        raise _invalid(question, "has an option that is not available")
    return Answer(question_id=question.id, selected_options=selected)


def _invalid(question: Question, problem: str) -> BadRequestError:
    return BadRequestError(f'"{question.label}" {problem}', "INVALID_ANSWER")


def _clean_name(value: str | None) -> str | None:
    name = (value or "").strip()
    if len(name) > CONTACT_MAX_LENGTH:
        raise BadRequestError(
            f"Name can have at most {CONTACT_MAX_LENGTH} characters", "INVALID_NAME"
        )
    if not _is_storable(name):
        raise BadRequestError("Name contains an invalid character", "INVALID_NAME")
    return name or None


def _clean_email(value: str | None) -> str | None:
    email = (value or "").strip()
    if not email:
        return None
    try:
        # Checked before and after, because normalizing can change the length.
        if len(email) <= CONTACT_MAX_LENGTH and _is_storable(email):
            email = _EMAIL.validate_python(email)
            if len(email) <= CONTACT_MAX_LENGTH:
                return email
    except ValidationError:
        pass
    raise BadRequestError("Enter a valid email address", "INVALID_EMAIL")
