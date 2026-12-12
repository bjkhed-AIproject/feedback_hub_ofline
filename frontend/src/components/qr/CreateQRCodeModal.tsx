import { Button, Dialog, Portal, Stack } from '@chakra-ui/react';
import { useRef, useState, type FormEvent } from 'react';
import { useCreateQRCode } from '../../hooks/useQRCodes';
import { getErrorMessage, getFieldErrors } from '../../services/api';
import { AnimatedInput } from '../ui/AnimatedInput';
import { ErrorState } from '../ui/ErrorState';
import { GradientButton } from '../ui/GradientButton';

const MAX_LABEL_LENGTH = 100;

const checkLabel = (label: string): string | undefined => {
  if (!label) return 'Enter a label.';
  // Counts characters like the API does: an emoji is one, not two.
  if ([...label].length > MAX_LABEL_LENGTH) return `Use at most ${MAX_LABEL_LENGTH} characters.`;
  return undefined;
};

export interface CreateQRCodeModalProps {
  formId: number;
  onClose: () => void;
}

/** Render it only while it is open, so it always starts empty. */
export function CreateQRCodeModal({ formId, onClose }: CreateQRCodeModalProps) {
  const create = useCreateQRCode(formId);
  const inputRef = useRef<HTMLInputElement>(null);
  const [label, setLabel] = useState('');
  const [labelError, setLabelError] = useState<string>();
  const [formError, setFormError] = useState<string>();

  const showLabelError = (message: string) => {
    setLabelError(message);
    inputRef.current?.focus();
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (create.isPending) return;
    setFormError(undefined);
    const trimmed = label.trim();
    const problem = checkLabel(trimmed);
    if (problem) {
      showLabelError(problem);
      return;
    }
    create.mutate(
      { label: trimmed },
      {
        onSuccess: onClose,
        onError: (error) => {
          const serverError = getFieldErrors(error).label;
          if (serverError) showLabelError(serverError);
          else setFormError(getErrorMessage(error));
        },
      },
    );
  };

  return (
    <Dialog.Root
      open
      placement="center"
      initialFocusEl={() => inputRef.current}
      closeOnEscape={!create.isPending}
      closeOnInteractOutside={!create.isPending}
      onOpenChange={({ open }) => {
        if (!open && !create.isPending) onClose();
      }}
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner px="4">
          <Dialog.Content rounded="2xl" asChild>
            <form noValidate onSubmit={handleSubmit}>
              <Dialog.Header>
                <Dialog.Title>Create a QR code</Dialog.Title>
              </Dialog.Header>
              <Dialog.Body>
                <Stack gap="4">
                  <Dialog.Description color="fg.muted">
                    Use one code for each place, so you can see where feedback comes from.
                  </Dialog.Description>
                  {formError && (
                    <ErrorState title="Could not create the QR code" message={formError} />
                  )}
                  <AnimatedInput
                    ref={inputRef}
                    label="Label"
                    required
                    autoComplete="off"
                    placeholder="Table 5"
                    helperText={'Where the code will be, such as "Table 5" or "Front desk".'}
                    value={label}
                    error={labelError}
                    onChange={(event) => {
                      setLabel(event.target.value);
                      setLabelError(undefined);
                    }}
                  />
                </Stack>
              </Dialog.Body>
              <Dialog.Footer>
                <Button variant="outline" disabled={create.isPending} onClick={onClose}>
                  Cancel
                </Button>
                <GradientButton type="submit" loading={create.isPending} loadingText="Creating">
                  Create
                </GradientButton>
              </Dialog.Footer>
            </form>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
