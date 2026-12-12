import { useRef, useState } from 'react';

type Errors<F extends string> = Partial<Record<F, string>>;

/** Inline errors for a form. `fields` is in page order, so the first invalid one gets focus. */
export function useFieldErrors<F extends string>(fields: readonly F[]) {
  const [errors, setErrors] = useState<Errors<F>>({});
  const inputs = useRef<Partial<Record<F, HTMLInputElement | null>>>({});

  /** Shows the errors and focuses the first. Returns whether any field has one. */
  const showErrors = (next: Errors<F>): boolean => {
    setErrors(next);
    const first = fields.find((field) => next[field]);
    if (first === undefined) return false;
    inputs.current[first]?.focus();
    return true;
  };

  const clearError = (field: F): void =>
    setErrors((current) => (current[field] ? { ...current, [field]: undefined } : current));

  const fieldProps = (field: F) => ({
    name: field,
    error: errors[field],
    ref: (input: HTMLInputElement | null) => {
      inputs.current[field] = input;
    },
  });

  return { fieldProps, showErrors, clearError };
}
