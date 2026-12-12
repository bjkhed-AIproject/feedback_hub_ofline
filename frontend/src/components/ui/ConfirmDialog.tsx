import { Button, Dialog, Portal } from '@chakra-ui/react';
import type { ReactNode } from 'react';

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  /** The dialog stays open. Close it when the action has succeeded. */
  onConfirm: () => void;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Blocks closing and shows progress on the confirm button. */
  isLoading?: boolean;
  /** Red confirm button. Default true. */
  isDestructive?: boolean;
}

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  isLoading = false,
  isDestructive = true,
}: ConfirmDialogProps) {
  return (
    <Dialog.Root
      role="alertdialog"
      placement="center"
      open={isOpen}
      closeOnEscape={!isLoading}
      closeOnInteractOutside={!isLoading}
      onOpenChange={({ open }) => {
        if (!open && !isLoading) onClose();
      }}
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner px="4">
          <Dialog.Content rounded="2xl">
            <Dialog.Header>
              <Dialog.Title>{title}</Dialog.Title>
            </Dialog.Header>
            <Dialog.Body>
              <Dialog.Description as="div" color="fg.muted">
                {description}
              </Dialog.Description>
            </Dialog.Body>
            <Dialog.Footer>
              <Button variant="outline" disabled={isLoading} onClick={onClose}>
                {cancelLabel}
              </Button>
              <Button
                colorPalette={isDestructive ? 'red' : 'brand'}
                loading={isLoading}
                loadingText={confirmLabel}
                onClick={onConfirm}
              >
                {confirmLabel}
              </Button>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
