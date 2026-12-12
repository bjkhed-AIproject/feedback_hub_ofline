import { Box, Text, Textarea } from '@chakra-ui/react';
import { useId } from 'react';
import type { AnswerInput, Question } from '../../types';
import { ChoiceInput } from './ChoiceInput';
import { RatingInput } from './RatingInput';

/** An answer without its question. Add `question_id` to get an `AnswerInput`. */
export type AnswerValue = Omit<AnswerInput, 'question_id'>;

export interface QuestionFieldProps {
  question: Pick<Question, 'type' | 'label' | 'options' | 'is_required'>;
  value: AnswerValue;
  onChange: (value: AnswerValue) => void;
  error?: string;
  disabled?: boolean;
}

/** One question as the customer sees it. It has no state and loads no dashboard code. */
export function QuestionField({
  question,
  value,
  onChange,
  error,
  disabled = false,
}: QuestionFieldProps) {
  const id = useId();
  const labelId = `${id}-label`;
  const errorId = `${id}-error`;
  const { type, label, options, is_required: required } = question;
  const shared = {
    labelId,
    describedBy: error ? errorId : undefined,
    invalid: Boolean(error),
    required,
    disabled,
  };

  const renderInput = () => {
    switch (type) {
      case 'rating':
        return (
          <RatingInput
            {...shared}
            value={value.rating_value ?? null}
            onChange={(rating) => onChange({ rating_value: rating })}
          />
        );
      case 'text':
        return (
          <Textarea
            aria-labelledby={labelId}
            aria-describedby={shared.describedBy}
            aria-invalid={shared.invalid}
            aria-required={required}
            disabled={disabled}
            maxLength={2000}
            rows={3}
            size="lg"
            rounded="xl"
            bg="bg.panel"
            value={value.text_value ?? ''}
            onChange={(event) => onChange({ text_value: event.target.value })}
          />
        );
      default:
        return (
          <ChoiceInput
            {...shared}
            options={options ?? []}
            multiple={type === 'multiple_choice'}
            value={value.selected_options ?? []}
            onChange={(selected) => onChange({ selected_options: selected })}
          />
        );
    }
  };

  return (
    <Box>
      <Text id={labelId} fontWeight="medium" mb="2" overflowWrap="anywhere">
        {label}{' '}
        {required && (
          <Text as="span" color="fg.error" fontWeight="normal" textStyle="sm">
            (required)
          </Text>
        )}
      </Text>
      {renderInput()}
      {error && (
        <Text id={errorId} color="fg.error" textStyle="sm" mt="1.5">
          {error}
        </Text>
      )}
    </Box>
  );
}
