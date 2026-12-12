import { Button, Field, NativeSelect } from '@chakra-ui/react';
import type { FormOptions } from '../../services/analyticsService';
import { formatNumber } from './analyticsDisplay';

export interface FormSelectorProps {
  /** Undefined while loading or if the forms could not be loaded. */
  options: FormOptions | undefined;
  isError: boolean;
  value: number | null;
  onChange: (formId: number | null) => void;
  onRetry: () => void;
}

/** A native select, which stays usable on phones and with a thousand forms. */
export function FormSelector({ options, isError, value, onChange, onRetry }: FormSelectorProps) {
  const items = options?.items ?? [];
  const isListed = value === null || items.some(({ id }) => id === value);

  return (
    <Field.Root w={{ base: 'full', sm: '72' }} invalid={isError && !options}>
      <Field.Label textStyle="sm">Form</Field.Label>
      <NativeSelect.Root>
        <NativeSelect.Field
          rounded="xl"
          bg="bg.panel"
          value={value ?? ''}
          onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}
        >
          <option value="">All forms</option>
          {!isListed && <option value={value}>{options ? 'Unknown form' : 'Loading forms'}</option>}
          {items.map(({ id, title }) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </NativeSelect.Field>
        <NativeSelect.Indicator />
      </NativeSelect.Root>
      {options && options.total > items.length && (
        <Field.HelperText>
          Lists your newest {formatNumber(items.length)} of {formatNumber(options.total)} forms.
          &quot;All forms&quot; includes every one.
        </Field.HelperText>
      )}
      <Field.ErrorText>
        Could not load your forms.
        <Button size="xs" variant="plain" px="1" onClick={onRetry}>
          Try again
        </Button>
      </Field.ErrorText>
    </Field.Root>
  );
}
