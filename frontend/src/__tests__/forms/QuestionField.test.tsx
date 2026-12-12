import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { QuestionField, type AnswerValue } from '../../components/forms/QuestionField';
import type { Question } from '../../types';
import { renderWithProviders } from '../utils';
import { makeQuestion } from './helpers';

const setup = (question: Partial<Question>, error?: string) => {
  const onChange = vi.fn();
  function Harness() {
    const [value, setValue] = useState<AnswerValue>({});
    return (
      <QuestionField
        question={makeQuestion(question)}
        value={value}
        error={error}
        onChange={(next) => {
          onChange(next);
          setValue(next);
        }}
      />
    );
  }
  renderWithProviders(<Harness />);
  return onChange;
};

it('rating: can be chosen with the keyboard and cleared when optional', async () => {
  const onChange = setup({ is_required: false });
  const user = userEvent.setup();
  expect(screen.getByRole('radiogroup')).toHaveAccessibleName('How was the food?');
  await user.click(screen.getByRole('radio', { name: '3 out of 5' }));
  await user.keyboard('{ArrowRight}');
  expect(onChange).toHaveBeenLastCalledWith({ rating_value: 4 });
  expect(screen.getByRole('radio', { name: '4 out of 5' })).toBeChecked();
  await user.click(screen.getByRole('button', { name: 'Clear rating' }));
  expect(onChange).toHaveBeenLastCalledWith({ rating_value: null });
});

it('text: has its label, required state and error', async () => {
  const onChange = setup({ type: 'text' }, 'Please answer this');
  const input = screen.getByRole('textbox', { name: /How was the food/ });
  expect(input).toBeInvalid();
  expect(input).toBeRequired();
  expect(input).toHaveAccessibleDescription('Please answer this');
  await userEvent.type(input, 'a');
  expect(onChange).toHaveBeenCalledWith({ text_value: 'a' });
});

it('single choice: keeps one option', async () => {
  const onChange = setup({ type: 'single_choice', options: ['Inside', 'Outside'] });
  expect(screen.getByRole('radiogroup')).toHaveAccessibleName(/How was the food/);
  await userEvent.click(screen.getByText('Inside'));
  await userEvent.click(screen.getByText('Outside'));
  expect(onChange).toHaveBeenLastCalledWith({ selected_options: ['Outside'] });
});

it('multiple choice: keeps several options in form order', async () => {
  const onChange = setup({ type: 'multiple_choice', options: ['A', 'B', 'C'] });
  expect(screen.getByRole('group')).toHaveAccessibleName(/How was the food/);
  await userEvent.click(screen.getByRole('checkbox', { name: 'C' }));
  await userEvent.click(screen.getByRole('checkbox', { name: 'A' }));
  expect(onChange).toHaveBeenLastCalledWith({ selected_options: ['A', 'C'] });
  await userEvent.click(screen.getByRole('checkbox', { name: 'C' }));
  expect(onChange).toHaveBeenLastCalledWith({ selected_options: ['A'] });
});
