"""Business logic for feedback forms.

Locking rule: everything that changes a form or its questions first locks the form
row with FOR UPDATE (`get_owned_form(..., for_update=True)`). A public submission
must lock the same row with FOR SHARE, and only then read the questions in a
separate query, keeping the lock until it commits. Submissions then run side by
side, but never at the same time as an edit: either the edit sees the new answers
and archives their questions, or the submission sees the edited questions.
"""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.exceptions import BadRequestError, ConflictError, NotFoundError
from app.models import Answer, Form, FormStatus, Question, Response
from app.schemas.common import Page
from app.schemas.form import (
    TITLE_MAX_LENGTH,
    FormInput,
    FormListItem,
    FormResponse,
    QuestionInput,
    QuestionResponse,
)

COPY_SUFFIX = " (copy)"


def get_owned_form(db: Session, form_id: int, user_id: int, *, for_update: bool = False) -> Form:
    """Return the user's form, or raise NotFoundError.

    Every owner endpoint that receives a form id must go through this check. A form
    of another user raises the same error as a missing one, so ids reveal nothing.

    `for_update` locks the row until the transaction ends and reloads it, which
    discards unflushed changes to it. Use it before changing a form or its
    questions. `form.questions` includes archived questions; use
    `get_active_questions` for the ones that customers see.
    """
    query = select(Form).where(Form.id == form_id, Form.user_id == user_id)
    if for_update:
        query = query.with_for_update().execution_options(populate_existing=True)
    form = db.scalar(query)
    if form is None:
        raise NotFoundError("Form")
    return form


def get_active_questions(db: Session, form_id: int) -> list[Question]:
    """Return the form's questions in order, without the archived ones.

    Does not check who owns the form.
    """
    query = (
        select(Question)
        .where(Question.form_id == form_id, Question.is_archived.is_(False))
        .order_by(Question.position, Question.id)
    )
    return list(db.scalars(query))


def list_forms(
    db: Session, user_id: int, *, status: FormStatus | None, page: int, per_page: int
) -> Page[FormListItem]:
    """Return one page of the user's forms, newest first."""
    conditions = [Form.user_id == user_id]
    if status is not None:
        conditions.append(Form.status == status)

    response_count = (
        select(func.count(Response.id))
        .where(Response.form_id == Form.id)
        .correlate(Form)
        .scalar_subquery()
    )
    query = (
        select(
            Form.id,
            Form.public_id,
            Form.title,
            Form.status,
            Form.created_at,
            response_count.label("response_count"),
        )
        .where(*conditions)
        .order_by(Form.created_at.desc(), Form.id.desc())
        .offset((page - 1) * per_page)
        .limit(per_page)
    )
    return Page(
        items=[FormListItem.model_validate(row) for row in db.execute(query)],
        total=db.scalar(select(func.count(Form.id)).where(*conditions)) or 0,
        page=page,
        per_page=per_page,
    )


def get_form(db: Session, form_id: int, user_id: int) -> FormResponse:
    """Return the user's form with its questions and response count."""
    return _to_response(db, get_owned_form(db, form_id, user_id))


def create_form(db: Session, user_id: int, data: FormInput) -> FormResponse:
    """Create a draft form."""
    if any(question.id is not None for question in data.questions):
        raise BadRequestError("New forms cannot refer to existing questions", "INVALID_QUESTION_ID")

    form = Form(
        user_id=user_id,
        title=data.title,
        description=data.description,
        thank_you_message=data.thank_you_message,
        collect_contact=data.collect_contact,
        questions=[
            _new_question(question, position) for position, question in enumerate(data.questions)
        ],
    )
    db.add(form)
    return _save(db, form)


def update_form(db: Session, form_id: int, user_id: int, data: FormInput) -> FormResponse:
    """Replace the form's fields and questions without losing any answer.

    Questions are matched by id. One that is left out is deleted if it has no
    answers, otherwise archived. Labels and options of answered questions may
    change; stored answers keep the option text the customer chose.
    """
    form = get_owned_form(db, form_id, user_id, for_update=True)
    existing = {question.id: question for question in get_active_questions(db, form.id)}
    answered = _answered_question_ids(db, form.id)

    # Check everything before changing anything.
    if form.status == FormStatus.PUBLISHED and not data.questions:
        raise BadRequestError(
            "A published form needs at least one question", "FORM_HAS_NO_QUESTIONS"
        )
    kept: set[int] = set()
    for item in data.questions:
        if item.id is None:
            continue
        if item.id not in existing:
            raise BadRequestError(
                f"Question {item.id} does not belong to this form or was removed",
                "INVALID_QUESTION_ID",
            )
        if item.id in kept:
            raise BadRequestError(
                f"Question {item.id} appears more than once", "INVALID_QUESTION_ID"
            )
        if item.id in answered and item.type != existing[item.id].type:
            raise ConflictError(
                "The type of a question that already has answers cannot be changed",
                "QUESTION_HAS_ANSWERS",
            )
        kept.add(item.id)

    form.title = data.title
    form.description = data.description
    form.thank_you_message = data.thank_you_message
    form.collect_contact = data.collect_contact
    # Set explicitly, because an edit may touch only the questions.
    form.updated_at = func.now()

    for question in existing.values():
        if question.id in kept:
            continue
        if question.id in answered:
            question.is_archived = True
        else:
            db.delete(question)

    for position, item in enumerate(data.questions):
        if item.id is None:
            question = _new_question(item, position)
            question.form_id = form.id
            db.add(question)
        else:
            question = existing[item.id]
            question.type = item.type
            question.label = item.label
            question.options = item.options
            question.is_required = item.is_required
            question.position = position

    return _save(db, form)


def delete_form(db: Session, form_id: int, user_id: int) -> None:
    """Delete the form with its questions, QR codes and responses."""
    db.delete(get_owned_form(db, form_id, user_id, for_update=True))
    db.commit()


def publish_form(db: Session, form_id: int, user_id: int) -> FormResponse:
    """Let a draft or closed form accept responses. Does nothing if it already does."""
    form = get_owned_form(db, form_id, user_id, for_update=True)
    if form.status != FormStatus.PUBLISHED:
        if not get_active_questions(db, form.id):
            raise BadRequestError(
                "Add at least one question before publishing", "FORM_HAS_NO_QUESTIONS"
            )
        form.status = FormStatus.PUBLISHED
    return _save(db, form)


def close_form(db: Session, form_id: int, user_id: int) -> FormResponse:
    """Stop the form from accepting responses. Does nothing if it is already closed."""
    form = get_owned_form(db, form_id, user_id, for_update=True)
    form.status = FormStatus.CLOSED
    return _save(db, form)


def duplicate_form(db: Session, form_id: int, user_id: int) -> FormResponse:
    """Copy the form and its active questions into a new draft."""
    # Locked so that the copy cannot mix the form before and after an edit.
    source = get_owned_form(db, form_id, user_id, for_update=True)
    title = source.title[: TITLE_MAX_LENGTH - len(COPY_SUFFIX)].rstrip() + COPY_SUFFIX
    copy = Form(
        user_id=user_id,
        title=title,
        description=source.description,
        thank_you_message=source.thank_you_message,
        collect_contact=source.collect_contact,
        questions=[
            Question(
                type=question.type,
                label=question.label,
                options=question.options,
                is_required=question.is_required,
                position=position,
            )
            for position, question in enumerate(get_active_questions(db, source.id))
        ],
    )
    db.add(copy)
    return _save(db, copy)


def _new_question(item: QuestionInput, position: int) -> Question:
    return Question(
        type=item.type,
        label=item.label,
        options=item.options,
        is_required=item.is_required,
        position=position,
    )


def _answered_question_ids(db: Session, form_id: int) -> set[int]:
    has_answer = select(Answer.id).where(Answer.question_id == Question.id).exists()
    return set(db.scalars(select(Question.id).where(Question.form_id == form_id, has_answer)))


def _save(db: Session, form: Form) -> FormResponse:
    """Commit, returning the form exactly as this transaction wrote it."""
    db.flush()
    result = _to_response(db, form)
    db.commit()
    return result


def _to_response(db: Session, form: Form) -> FormResponse:
    response_count = db.scalar(select(func.count(Response.id)).where(Response.form_id == form.id))
    questions = get_active_questions(db, form.id)
    return FormResponse(
        id=form.id,
        public_id=form.public_id,
        title=form.title,
        description=form.description,
        status=form.status,
        thank_you_message=form.thank_you_message,
        collect_contact=form.collect_contact,
        response_count=response_count or 0,
        questions=[QuestionResponse.model_validate(question) for question in questions],
        created_at=form.created_at,
        updated_at=form.updated_at,
    )
