import type { FormStatus, QuestionType } from '../../types';

export const STATUS_LABELS: Record<FormStatus, string> = {
  draft: 'Draft',
  published: 'Published',
  closed: 'Closed',
};

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  rating: 'Rating (1-5)',
  text: 'Text',
  single_choice: 'Single choice',
  multiple_choice: 'Multiple choice',
};

export const formatResponseCount = (count: number): string =>
  `${count.toLocaleString()} ${count === 1 ? 'response' : 'responses'}`;

export const formatDate = (value: string): string =>
  new Date(value).toLocaleDateString(undefined, { dateStyle: 'medium' });
