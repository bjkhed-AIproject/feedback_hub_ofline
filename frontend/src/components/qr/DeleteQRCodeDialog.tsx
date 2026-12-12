import { Text } from '@chakra-ui/react';
import { useDeleteQRCode } from '../../hooks/useQRCodes';
import type { QRCode } from '../../types';
import { ConfirmDialog } from '../ui/ConfirmDialog';

export interface DeleteQRCodeDialogProps {
  qrCode: QRCode;
  onClose: () => void;
}

/** Render it only while it is open. */
export function DeleteQRCodeDialog({ qrCode, onClose }: DeleteQRCodeDialogProps) {
  const deleteQRCode = useDeleteQRCode();
  return (
    <ConfirmDialog
      isOpen
      onClose={onClose}
      onConfirm={() => deleteQRCode.mutate(qrCode, { onSuccess: onClose })}
      isLoading={deleteQRCode.isPending}
      title="Delete this QR code?"
      confirmLabel="Delete QR code"
      description={
        <>
          <Text overflowWrap="anywhere">
            Printed copies will still open the form, but new scans and responses will no longer be
            tracked under &ldquo;{qrCode.label}&rdquo;.
          </Text>
          <Text mt="2">
            Responses you already received are kept, without this label. This cannot be undone.
          </Text>
        </>
      }
    />
  );
}
