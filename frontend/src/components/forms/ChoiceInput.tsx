import { Checkbox, RadioGroup, Stack } from '@chakra-ui/react';

export interface ChoiceInputProps {
  options: string[];
  /** The chosen options. At most one unless `multiple` is set. */
  value: string[];
  onChange: (value: string[]) => void;
  multiple?: boolean;
  /** Id of the element that holds the question. */
  labelId: string;
  describedBy?: string;
  required?: boolean;
  invalid?: boolean;
  disabled?: boolean;
}

/** Radio buttons, or checkboxes if `multiple` is set. */
export function ChoiceInput({
  options,
  value,
  onChange,
  multiple = false,
  labelId,
  describedBy,
  required = false,
  invalid = false,
  disabled = false,
}: ChoiceInputProps) {
  if (!multiple) {
    return (
      <RadioGroup.Root
        ids={{ label: labelId }}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        required={required}
        invalid={invalid}
        disabled={disabled}
        value={value[0] ?? null}
        onValueChange={(details) => onChange(details.value ? [details.value] : [])}
      >
        <Stack gap="1">
          {options.map((option) => (
            <RadioGroup.Item key={option} value={option} py="2" alignItems="flex-start">
              <RadioGroup.ItemHiddenInput />
              <RadioGroup.ItemIndicator mt="0.5" />
              <RadioGroup.ItemText overflowWrap="anywhere">{option}</RadioGroup.ItemText>
            </RadioGroup.Item>
          ))}
        </Stack>
      </RadioGroup.Root>
    );
  }

  const toggle = (option: string, isChecked: boolean) =>
    onChange(options.filter((item) => (item === option ? isChecked : value.includes(item))));

  return (
    <Stack gap="1" role="group" aria-labelledby={labelId} aria-describedby={describedBy}>
      {options.map((option) => (
        <Checkbox.Root
          key={option}
          py="2"
          alignItems="flex-start"
          invalid={invalid}
          disabled={disabled}
          checked={value.includes(option)}
          onCheckedChange={(details) => toggle(option, details.checked === true)}
        >
          <Checkbox.HiddenInput />
          <Checkbox.Control mt="0.5" />
          <Checkbox.Label overflowWrap="anywhere">{option}</Checkbox.Label>
        </Checkbox.Root>
      ))}
    </Stack>
  );
}
