import { Field, Input, Textarea, type InputProps, type TextareaProps } from '@chakra-ui/react';
import type { ReactNode, Ref } from 'react';

interface FieldOptions {
  label: ReactNode;
  /** Shown below the field and read out by screen readers. Also marks the field as invalid. */
  error?: string;
  helperText?: ReactNode;
}

export interface AnimatedInputProps extends InputProps, FieldOptions {
  ref?: Ref<HTMLInputElement>;
}
export interface AnimatedTextareaProps extends TextareaProps, FieldOptions {
  ref?: Ref<HTMLTextAreaElement>;
}

interface AnimatedFieldProps extends FieldOptions {
  id?: string;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  children: ReactNode;
}

function AnimatedField({ id, label, error, helperText, children, ...state }: AnimatedFieldProps) {
  return (
    <Field.Root invalid={Boolean(error)} ids={id ? { control: id } : undefined} {...state}>
      <Field.Label>
        {label}
        <Field.RequiredIndicator />
      </Field.Label>
      {children}
      {helperText && <Field.HelperText>{helperText}</Field.HelperText>}
      <Field.ErrorText>{error}</Field.ErrorText>
    </Field.Root>
  );
}

const controlStyles = {
  rounded: 'xl',
  bg: 'bg.panel',
  transitionProperty: 'transform, border-color, box-shadow',
  transitionDuration: 'fast',
  _focusVisible: { transform: 'scale(1.005)', boxShadow: 'sm' },
} as const;

/** Text input with label and error. Takes all Chakra `Input` props, including `ref`. */
export function AnimatedInput({
  id,
  label,
  error,
  helperText,
  required,
  disabled,
  readOnly,
  ...props
}: AnimatedInputProps) {
  return (
    <AnimatedField {...{ id, label, error, helperText, required, disabled, readOnly }}>
      <Input size="lg" {...controlStyles} {...props} />
    </AnimatedField>
  );
}

/** Same as AnimatedInput, for longer text. */
export function AnimatedTextarea({
  id,
  label,
  error,
  helperText,
  required,
  disabled,
  readOnly,
  ...props
}: AnimatedTextareaProps) {
  return (
    <AnimatedField {...{ id, label, error, helperText, required, disabled, readOnly }}>
      <Textarea size="lg" rows={3} {...controlStyles} {...props} />
    </AnimatedField>
  );
}
