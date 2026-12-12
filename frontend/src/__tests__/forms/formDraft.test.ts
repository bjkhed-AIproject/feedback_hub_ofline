import { describe, expect, it } from 'vitest';
import {
  changeQuestionType,
  createOption,
  createQuestion,
  createStarterDraft,
  currentServerErrors,
  draftFromForm,
  draftToInput,
  mapServerErrors,
  validateDraft,
  type FormDraft,
} from '../../components/forms/formDraft';
import { makeForm } from './helpers';

const draftWith = (values: Partial<FormDraft>): FormDraft => ({
  ...createStarterDraft(),
  title: 'Survey',
  ...values,
});

const choice = (...options: string[]) => ({
  ...createQuestion('single_choice', { label: 'Pick one' }),
  options: options.map(createOption),
});

describe('validateDraft', () => {
  it('accepts values at the limits and rejects values above them', () => {
    const atLimit = draftWith({
      title: 'a'.repeat(200),
      description: 'a'.repeat(2000),
      thank_you_message: 'a'.repeat(2000),
      questions: [
        createQuestion('text', { label: 'a'.repeat(500) }),
        choice('a'.repeat(200), 'b'),
        ...Array.from({ length: 48 }, () => createQuestion('text', { label: 'x' })),
      ],
    });
    expect(validateDraft(atLimit)).toEqual({});

    const text = createQuestion('text', { label: 'a'.repeat(501) });
    const pick = choice('a'.repeat(201), 'b');
    const above = validateDraft(
      draftWith({
        title: 'a'.repeat(201),
        description: 'a'.repeat(2001),
        thank_you_message: 'a'.repeat(2001),
        questions: [
          text,
          pick,
          ...Array.from({ length: 49 }, () => createQuestion('text', { label: 'x' })),
        ],
      }),
    );
    expect(Object.keys(above).sort()).toEqual(
      [
        'title',
        'description',
        'thank_you_message',
        'questions',
        `${text.key}.label`,
        `${pick.key}.options.${pick.options[0]?.key}`,
      ].sort(),
    );
  });

  it('counts an emoji as one character, like the server', () => {
    expect(validateDraft(draftWith({ title: '😀'.repeat(200) }))).toEqual({});
  });

  it('needs a title, a label and 2 to 20 unique, filled options', () => {
    const blank = createQuestion('rating', { label: '  ' });
    const single = choice('a');
    const many = choice(...Array.from({ length: 21 }, (_, index) => `o${index}`));
    const same = choice('Yes', ' Yes ', '');
    const errors = validateDraft(
      draftWith({ title: ' ', questions: [blank, single, many, same] }),
    );
    expect(errors.title).toBe('Enter a title.');
    expect(errors[`${blank.key}.label`]).toBe('Enter the question.');
    expect(errors[`${single.key}.options`]).toBe('Add 2 to 20 options.');
    expect(errors[`${many.key}.options`]).toBe('Add 2 to 20 options.');
    expect(errors[`${same.key}.options.${same.options[1]?.key}`]).toMatch(/already in the list/);
    expect(errors[`${same.key}.options.${same.options[2]?.key}`]).toMatch(/Enter the option/);
  });
});

it('draftToInput keeps ids of saved questions and leaves them out for new ones', () => {
  const draft = draftFromForm(makeForm());
  draft.questions.push(createQuestion('text', { label: ' New ' }));
  const { questions } = draftToInput(draft);
  expect(questions.map(({ id }) => id)).toEqual([11, 12, undefined]);
  expect(questions[2]).toEqual({ type: 'text', label: 'New', options: null, is_required: false });
});

it('changing the type and back keeps the options', () => {
  const question = choice('a', 'b');
  const asText = changeQuestionType(question, 'text');
  expect(draftToInput(draftWith({ questions: [asText] })).questions[0]?.options).toBeNull();
  expect(changeQuestionType(asText, 'multiple_choice').options).toEqual(question.options);
});

describe('server errors', () => {
  it('are connected to the question at the submitted position, until it is edited', () => {
    const [first, second] = [createQuestion('text', { label: 'a' }), choice('a', 'b')];
    const submitted = draftWith({ questions: [first, second] });
    const { errors, complete } = mapServerErrors(
      {
        title: 'Bad title',
        'questions.0.label': 'Bad label',
        'questions.1': 'Bad question',
        'questions.1.options.1': 'Bad option',
      },
      submitted,
    );
    expect(complete).toBe(true);
    expect(errors).toEqual({
      title: 'Bad title',
      [`${first.key}.label`]: 'Bad label',
      [second.key]: 'Bad question',
      [`${second.key}.options.${second.options[1]?.key}`]: 'Bad option',
    });

    const edited = {
      ...submitted,
      title: 'Better',
      questions: [second, { ...first, label: 'better' }],
    };
    expect(Object.values(currentServerErrors(errors, submitted, edited))).toEqual([
      'Bad question',
      'Bad option',
    ]);
  });

  it('reports messages that belong to no field', () => {
    const draft = draftWith({});
    expect(mapServerErrors({}, draft).complete).toBe(false);
    expect(mapServerErrors({ other: 'x' }, draft).complete).toBe(false);
    expect(mapServerErrors({ 'questions.9.label': 'x' }, draft).complete).toBe(false);
  });
});
