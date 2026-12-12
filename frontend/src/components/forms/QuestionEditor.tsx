import { Field, Flex, Heading, IconButton, NativeSelect, Stack, Switch, Text } from '@chakra-ui/react';
import { memo } from 'react';
import { LuArrowDown, LuArrowUp, LuTrash2 } from 'react-icons/lu';
import type { QuestionType } from '../../types';
import { AnimatedInput } from '../ui/AnimatedInput';
import { GlassCard } from '../ui/GlassCard';
import { QUESTION_TYPE_LABELS } from './formDisplay';
import {
  changeQuestionType,
  isChoiceType,
  type DraftErrors,
  type QuestionDraft,
} from './formDraft';
import { OptionsEditor } from './OptionsEditor';

export interface QuestionEditorProps {
  question: QuestionDraft;
  /** Position in the form, from 0. */
  index: number;
  total: number;
  errors: DraftErrors;
  /** Shown under the type, for example when answers may prevent a change. */
  typeHint?: string;
  onChange: (question: QuestionDraft) => void;
  onMove: (index: number, offset: -1 | 1) => void;
  onRemove: (index: number) => void;
  requestFocus: (elementId: string) => void;
}

/** Memoized, because a form can have 50 of these. Pass callbacks that stay the same. */
export const QuestionEditor = memo(function QuestionEditor({
  question,
  index,
  total,
  errors,
  typeHint,
  onChange,
  onMove,
  onRemove,
  requestFocus,
}: QuestionEditorProps) {
  const { key } = question;
  const name = `question ${index + 1}`;
  const typeError = errors[`${key}.type`];

  return (
    <GlassCard hoverable={false} role="group" aria-labelledby={`${key}-heading`}>
      <Flex justify="space-between" align="center" mb="4">
        <Heading as="h3" size="sm" id={`${key}-heading`}>
          Question {index + 1}
        </Heading>
        <Flex gap="1">
          <IconButton
            id={`${key}-up`}
            size="sm"
            variant="ghost"
            aria-label={`Move ${name} up`}
            disabled={index === 0}
            onClick={() => onMove(index, -1)}
          >
            <LuArrowUp />
          </IconButton>
          <IconButton
            id={`${key}-down`}
            size="sm"
            variant="ghost"
            aria-label={`Move ${name} down`}
            disabled={index === total - 1}
            onClick={() => onMove(index, 1)}
          >
            <LuArrowDown />
          </IconButton>
          <IconButton
            size="sm"
            variant="ghost"
            color="red.fg"
            aria-label={`Remove ${name}`}
            onClick={() => onRemove(index)}
          >
            <LuTrash2 />
          </IconButton>
        </Flex>
      </Flex>
      <Stack gap="4">
        {errors[key] && (
          <Text color="fg.error" textStyle="sm" data-form-error tabIndex={-1}>
            {errors[key]}
          </Text>
        )}
        <AnimatedInput
          id={`${key}-label`}
          label="Question"
          required
          value={question.label}
          error={errors[`${key}.label`]}
          onChange={(event) => onChange({ ...question, label: event.target.value })}
        />
        <Field.Root invalid={Boolean(typeError)}>
          <Field.Label>Answer type</Field.Label>
          <NativeSelect.Root>
            <NativeSelect.Field
              rounded="xl"
              bg="bg.panel"
              value={question.type}
              onChange={(event) =>
                onChange(changeQuestionType(question, event.target.value as QuestionType))
              }
            >
              {Object.entries(QUESTION_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
          {typeHint && <Field.HelperText>{typeHint}</Field.HelperText>}
          <Field.ErrorText>{typeError}</Field.ErrorText>
        </Field.Root>
        {isChoiceType(question.type) && (
          <OptionsEditor
            questionKey={key}
            options={question.options}
            errors={errors}
            onChange={(options) => onChange({ ...question, options })}
            requestFocus={requestFocus}
          />
        )}
        <Switch.Root
          alignSelf="flex-start"
          checked={question.is_required}
          onCheckedChange={({ checked }) => onChange({ ...question, is_required: checked })}
        >
          <Switch.HiddenInput />
          <Switch.Control />
          <Switch.Label>Required</Switch.Label>
        </Switch.Root>
      </Stack>
    </GlassCard>
  );
});
