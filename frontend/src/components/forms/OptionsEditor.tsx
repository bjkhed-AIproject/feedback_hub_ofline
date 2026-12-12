import { Button, Fieldset, Flex, IconButton, Stack, Text } from '@chakra-ui/react';
import { LuPlus, LuX } from 'react-icons/lu';
import { AnimatedInput } from '../ui/AnimatedInput';
import { createOption, LIMITS, type DraftErrors, type OptionDraft } from './formDraft';

export interface OptionsEditorProps {
  questionKey: string;
  options: OptionDraft[];
  errors: DraftErrors;
  onChange: (options: OptionDraft[]) => void;
  /** Moves the keyboard focus to the element with this id after the next change. */
  requestFocus: (elementId: string) => void;
}

const inputId = (option: OptionDraft): string => `${option.key}-input`;

export function OptionsEditor({
  questionKey,
  options,
  errors,
  onChange,
  requestFocus,
}: OptionsEditorProps) {
  const listError = errors[`${questionKey}.options`];
  const isFull = options.length >= LIMITS.maxOptions;

  const addAfter = (index: number) => {
    if (isFull) return;
    const option = createOption();
    requestFocus(inputId(option));
    onChange(options.toSpliced(index + 1, 0, option));
  };

  const remove = (index: number) => {
    const next = options.toSpliced(index, 1);
    const neighbour = next[Math.min(index, next.length - 1)];
    if (neighbour) requestFocus(inputId(neighbour));
    onChange(next);
  };

  return (
    <Fieldset.Root>
      <Fieldset.Legend textStyle="sm">Options</Fieldset.Legend>
      <Stack gap="2" mt="2">
        {options.map((option, index) => (
          <Flex key={option.key} gap="2" align="flex-start">
            <AnimatedInput
              id={inputId(option)}
              label={`Option ${index + 1}`}
              size="md"
              value={option.value}
              error={errors[`${questionKey}.options.${option.key}`]}
              onChange={(event) =>
                onChange(options.with(index, { ...option, value: event.target.value }))
              }
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) addAfter(index);
              }}
            />
            <IconButton
              mt="6"
              variant="ghost"
              aria-label={`Remove option ${index + 1}`}
              disabled={options.length <= LIMITS.minOptions}
              onClick={() => remove(index)}
            >
              <LuX />
            </IconButton>
          </Flex>
        ))}
      </Stack>
      {listError && (
        <Text color="fg.error" textStyle="sm" mt="2" data-form-error tabIndex={-1}>
          {listError}
        </Text>
      )}
      <Button
        mt="3"
        size="sm"
        variant="outline"
        alignSelf="flex-start"
        disabled={isFull}
        onClick={() => addAfter(options.length - 1)}
      >
        <LuPlus aria-hidden /> Add option
      </Button>
    </Fieldset.Root>
  );
}
