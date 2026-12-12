import { Text } from '@chakra-ui/react';
import { useDeleteForm, useForm, type FormRef } from '../../hooks/useForms';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { formatResponseCount } from './formDisplay';

export interface DeleteFormDialogProps {
  form: FormRef;
  onClose: () => void;
  onDeleted?: () => void;
}

/** Render it only while it is open: it then loads the latest response count. */
export function DeleteFormDialog({ form, onClose, onDeleted }: DeleteFormDialogProps) {
  const deleteForm = useDeleteForm();
  const { data } = useForm(form.id, {
    alwaysRefetch: true,
    enabled: !deleteForm.isPending && !deleteForm.isSuccess,
  });
  const count = data?.response_count ?? form.response_count;

  const confirm = () =>
    deleteForm.mutate(form, {
      onSuccess: () => {
        onClose();
        onDeleted?.();
      },
    });

  return (
    <ConfirmDialog
      isOpen
      onClose={onClose}
      onConfirm={confirm}
      isLoading={deleteForm.isPending}
      title="Delete this form?"
      confirmLabel="Delete form"
      description={
        <>
          <Text overflowWrap="anywhere">
            &ldquo;{form.title}&rdquo; and its QR codes will be deleted. Printed codes will stop
            working.
          </Text>
          <Text mt="2" fontWeight="medium" color="fg" aria-live="polite">
            {count > 0
              ? `${formatResponseCount(count)} will be lost. This cannot be undone.`
              : 'It has no responses. This cannot be undone.'}
          </Text>
        </>
      }
    />
  );
}
