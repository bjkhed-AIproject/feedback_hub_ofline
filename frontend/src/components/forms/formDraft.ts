import type { Form, FormInput, Question, QuestionInput, QuestionType } from '../../types';

export const LIMITS = {
  title: 200,
  label: 500,
  option: 200,
  longText: 2000,
  questions: 50,
  minOptions: 2,
  maxOptions: 20,
} as const;

export interface OptionDraft {
  key: string;
  value: string;
}

/** `key` stays the same while the question is edited or moved. `id` exists once it is saved. */
export interface QuestionDraft {
  key: string;
  id?: number;
  type: QuestionType;
  label: string;
  /** Kept when the type changes, so switching back loses nothing. */
  options: OptionDraft[];
  is_required: boolean;
}

export interface FormDraft {
  title: string;
  description: string;
  thank_you_message: string;
  collect_contact: boolean;
  questions: QuestionDraft[];
}

/**
 * Messages by field: `title`, `description`, `thank_you_message`, `questions`, or for a
 * question `{key}`, `{key}.label`, `{key}.type`, `{key}.options`, `{key}.options.{optionKey}`.
 */
export type DraftErrors = Record<string, string>;

let nextKey = 0;
const newKey = (prefix: string): string => {
  nextKey += 1;
  return `${prefix}${nextKey}`;
};

export const isChoiceType = (type: QuestionType): boolean =>
  type === 'single_choice' || type === 'multiple_choice';

export const createOption = (value = ''): OptionDraft => ({ key: newKey('o'), value });

const blankOptions = (): OptionDraft[] => [createOption(), createOption()];

export const createQuestion = (
  type: QuestionType,
  values: Partial<Pick<QuestionDraft, 'label' | 'is_required'>> = {},
): QuestionDraft => ({
  key: newKey('q'),
  type,
  label: '',
  is_required: false,
  ...values,
  options: isChoiceType(type) ? blankOptions() : [],
});

export const changeQuestionType = (question: QuestionDraft, type: QuestionType): QuestionDraft => ({
  ...question,
  type,
  options: isChoiceType(type) && question.options.length === 0 ? blankOptions() : question.options,
});

const draftFromQuestion = (question: Question): QuestionDraft => ({
  key: newKey('q'),
  id: question.id,
  type: question.type,
  label: question.label,
  options: (question.options ?? []).map(createOption),
  is_required: question.is_required,
});

export const createStarterDraft = (): FormDraft => ({
  title: '',
  description: '',
  thank_you_message: '',
  collect_contact: false,
  questions: [
    createQuestion('rating', { label: 'How was your experience?', is_required: true }),
    createQuestion('text', { label: 'What could we do better?' }),
  ],
});

export const draftFromForm = (form: Form): FormDraft => ({
  title: form.title,
  description: form.description ?? '',
  thank_you_message: form.thank_you_message ?? '',
  collect_contact: form.collect_contact,
  questions: [...form.questions].sort((a, b) => a.position - b.position).map(draftFromQuestion),
});

export const draftToInput = (draft: FormDraft): FormInput => ({
  title: draft.title.trim(),
  description: draft.description.trim() || null,
  thank_you_message: draft.thank_you_message.trim() || null,
  collect_contact: draft.collect_contact,
  questions: draft.questions.map(({ id, type, label, options, is_required }): QuestionInput => ({
    ...(id === undefined ? {} : { id }),
    type,
    label: label.trim(),
    options: isChoiceType(type) ? options.map((option) => option.value.trim()) : null,
    is_required,
  })),
});

/** Python counts code points and JavaScript counts UTF-16 units, so an emoji would differ. */
const lengthOf = (text: string): number => Array.from(text.trim()).length;

const tooLong = (text: string, limit: number): string | undefined => {
  const length = lengthOf(text);
  return length > limit
    ? `Use at most ${limit.toLocaleString('en')} characters (now ${length.toLocaleString('en')}).`
    : undefined;
};

/** The same limits as the server, so most mistakes are found before saving. */
export const validateDraft = (draft: FormDraft): DraftErrors => {
  const errors: DraftErrors = {};
  const set = (key: string, message: string | undefined): void => {
    if (message) errors[key] = message;
  };

  set('title', draft.title.trim() ? tooLong(draft.title, LIMITS.title) : 'Enter a title.');
  set('description', tooLong(draft.description, LIMITS.longText));
  set('thank_you_message', tooLong(draft.thank_you_message, LIMITS.longText));
  if (draft.questions.length > LIMITS.questions) {
    set('questions', `Use at most ${LIMITS.questions} questions.`);
  }

  for (const { key, label, type, options } of draft.questions) {
    set(`${key}.label`, label.trim() ? tooLong(label, LIMITS.label) : 'Enter the question.');
    if (!isChoiceType(type)) continue;

    if (options.length < LIMITS.minOptions || options.length > LIMITS.maxOptions) {
      set(`${key}.options`, `Add ${LIMITS.minOptions} to ${LIMITS.maxOptions} options.`);
    }
    const seen = new Set<string>();
    for (const option of options) {
      const value = option.value.trim();
      const duplicate = seen.has(value) ? 'This option is already in the list.' : undefined;
      set(
        `${key}.options.${option.key}`,
        value ? (duplicate ?? tooLong(value, LIMITS.option)) : 'Enter the option or remove it.',
      );
      seen.add(value);
    }
  }
  return errors;
};

const FORM_FIELDS = ['title', 'description', 'thank_you_message', 'questions'];

const draftErrorKey = (path: string, draft: FormDraft): string | undefined => {
  if (FORM_FIELDS.includes(path)) return path;
  const match = /^questions\.(\d+)(?:\.(\w+))?(?:\.(\d+))?$/.exec(path);
  const question = match && draft.questions[Number(match[1])];
  if (!question) return undefined;
  const [, , field, optionIndex] = match;
  if (field === 'label' || field === 'type') return `${question.key}.${field}`;
  if (field === 'options' && isChoiceType(question.type)) {
    const option = optionIndex === undefined ? undefined : question.options[Number(optionIndex)];
    return option ? `${question.key}.options.${option.key}` : `${question.key}.options`;
  }
  return question.key;
};

/**
 * Connect 422 errors such as `questions.0.label` to the question that was sent at that
 * position. `complete` is false if some message belongs to no field.
 */
export const mapServerErrors = (
  fieldErrors: Record<string, string>,
  submitted: FormDraft,
): { errors: DraftErrors; complete: boolean } => {
  const errors: DraftErrors = {};
  const entries = Object.entries(fieldErrors);
  let complete = entries.length > 0;
  for (const [path, message] of entries) {
    const key = draftErrorKey(path, submitted);
    if (key === undefined) complete = false;
    else errors[key] ??= message;
  }
  return { errors, complete };
};

/** Server errors for the parts that have not been edited since they were sent. */
export const currentServerErrors = (
  errors: DraftErrors,
  submitted: FormDraft,
  draft: FormDraft,
): DraftErrors =>
  Object.fromEntries(
    Object.entries(errors).filter(([key]) => {
      if (key in submitted) {
        const field = key as keyof FormDraft;
        return submitted[field] === draft[field];
      }
      const questionKey = key.split('.')[0];
      const question = submitted.questions.find((item) => item.key === questionKey);
      return question !== undefined && draft.questions.includes(question);
    }),
  );
