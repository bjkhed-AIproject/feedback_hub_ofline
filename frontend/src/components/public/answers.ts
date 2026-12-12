import type { AnswerInput, PublicForm, Question, SubmitInput } from '../../types';
import type { AnswerValue } from '../forms/QuestionField';

export const TEXT_MAX_LENGTH = 2000;
/** The character counter appears from here on. */
export const TEXT_COUNTER_FROM = 1800;
export const CONTACT_MAX_LENGTH = 255;

export type Answers = Record<number, AnswerValue>;

export interface ContactValues {
  name: string;
  email: string;
}

/** Problems by field: a question id, or "name" and "email". */
export type FormErrors = Partial<Record<number | 'name' | 'email', string>>;

/** The answer in the shape the API expects, or null if the question is not answered. */
export const toAnswerInput = (question: Question, value: AnswerValue = {}): AnswerInput | null => {
  const { id: question_id } = question;
  switch (question.type) {
    case 'rating':
      return value.rating_value ? { question_id, rating_value: value.rating_value } : null;
    case 'text': {
      const text = value.text_value?.trim();
      return text ? { question_id, text_value: text } : null;
    }
    default: {
      const options = (value.selected_options ?? []).filter((option) =>
        question.options?.includes(option),
      );
      return options.length > 0 ? { question_id, selected_options: options } : null;
    }
  }
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const REQUIRED_MESSAGE = 'Please answer this question.';
export const EMPTY_MESSAGE = 'Please answer at least one question before sending.';

/** Checks everything the server checks that the customer can fix. Keys are in form order. */
export const validate = (
  form: PublicForm,
  answers: Answers,
  contact: ContactValues,
): FormErrors => {
  const errors: FormErrors = {};
  for (const question of form.questions) {
    const value = answers[question.id];
    if (question.is_required && !toAnswerInput(question, value)) {
      errors[question.id] = REQUIRED_MESSAGE;
    } else if (question.type === 'text' && (value?.text_value?.trim().length ?? 0) > TEXT_MAX_LENGTH) {
      errors[question.id] = `Please shorten this to ${TEXT_MAX_LENGTH.toLocaleString()} characters.`;
    }
  }
  if (form.collect_contact) {
    const name = contact.name.trim();
    const email = contact.email.trim();
    if (name.length > CONTACT_MAX_LENGTH) {
      errors.name = `Please use at most ${CONTACT_MAX_LENGTH} characters.`;
    }
    if (email && (email.length > CONTACT_MAX_LENGTH || !EMAIL.test(email))) {
      errors.email = 'Please check this email address, or leave it empty.';
    }
  }
  return errors;
};

export const buildSubmission = (
  form: PublicForm,
  answers: Answers,
  contact: ContactValues,
  src: string | null,
): SubmitInput => ({
  src,
  customer_name: (form.collect_contact && contact.name.trim()) || null,
  customer_email: (form.collect_contact && contact.email.trim()) || null,
  answers: form.questions.flatMap((question) => toAnswerInput(question, answers[question.id]) ?? []),
});
