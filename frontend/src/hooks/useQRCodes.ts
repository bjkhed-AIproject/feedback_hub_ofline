import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useCallback } from 'react';
import { getImageFileName, saveBlob } from '../components/qr/qrFiles';
import { queryKeys } from '../lib/queryKeys';
import { toast } from '../lib/toast';
import { getErrorMessage, getErrorStatus } from '../services/api';
import { qrCodeService } from '../services/qrCodeService';
import type { QRCode, QRCodeInput, QRImageFormat } from '../types';

// ---------- Queries ----------

/** The form's QR codes, newest first. */
export const useQRCodes = (formId: number) =>
  useQuery({
    queryKey: queryKeys.qrCodes.list(formId),
    queryFn: () => qrCodeService.list(formId),
  });

/** An image depends only on the link, so it stays valid until FRONTEND_URL changes. */
const imageOptions = (qrCode: QRCode, format: QRImageFormat) =>
  queryOptions({
    queryKey: [...queryKeys.qrCodes.image(qrCode.id), format, qrCode.url],
    queryFn: () => qrCodeService.getImage(qrCode.id, format),
    staleTime: Infinity,
  });

/** The preview. It is the PNG, so downloading that needs no second request. */
export const useQRCodeImage = (qrCode: QRCode, enabled: boolean) =>
  useQuery({ ...imageOptions(qrCode, 'png'), enabled });

/**
 * A ref for an `<img>` that shows the blob. The object URL lives as long as the element
 * shows this blob: React calls the cleanup when the element goes, when the blob changes,
 * and when StrictMode detaches and reattaches refs, so no URL leaks and none is reused
 * after it was revoked.
 */
export const useBlobImageRef = (blob: Blob | undefined) =>
  useCallback(
    (image: HTMLImageElement | null) => {
      if (!image || !blob) return undefined;
      const url = URL.createObjectURL(blob);
      image.src = url;
      return () => {
        image.removeAttribute('src');
        URL.revokeObjectURL(url);
      };
    },
    [blob],
  );

// ---------- Mutations ----------

/** Show the change at once, then load the latest counts. */
const updateList = (
  queryClient: QueryClient,
  formId: number,
  update: (qrCodes: QRCode[]) => QRCode[],
) => {
  const queryKey = queryKeys.qrCodes.list(formId);
  queryClient.setQueryData<QRCode[]>(queryKey, (current) => current && update(current));
  void queryClient.invalidateQueries({ queryKey });
  void queryClient.invalidateQueries({ queryKey: queryKeys.analytics.all });
};

/** Errors are left to the caller, which shows them next to the field. */
export const useCreateQRCode = (formId: number) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: QRCodeInput) => qrCodeService.create(formId, input),
    onSuccess: (qrCode) => {
      toast.success('QR code created', `"${qrCode.label}" is ready to download.`);
      updateList(queryClient, formId, (qrCodes) => [qrCode, ...qrCodes]);
    },
  });
};

export const useDeleteQRCode = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (qrCode: QRCode) => {
      try {
        await qrCodeService.remove(qrCode.id);
      } catch (error) {
        // Already deleted, for example in another tab.
        if (getErrorStatus(error) !== 404) throw error;
      }
    },
    onSuccess: (_, qrCode) => {
      toast.success('QR code deleted', `Responses from "${qrCode.label}" were kept.`);
      updateList(queryClient, qrCode.form_id, (qrCodes) =>
        qrCodes.filter(({ id }) => id !== qrCode.id),
      );
      // Responses show the label of their QR code.
      void queryClient.invalidateQueries({ queryKey: queryKeys.responses.all });
    },
    onError: (error) => toast.error('Could not delete the QR code', getErrorMessage(error)),
  });
};

export const useDownloadQRCode = (qrCode: QRCode, format: QRImageFormat) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const blob = await queryClient.fetchQuery(imageOptions(qrCode, format));
      saveBlob(blob, getImageFileName(qrCode.label, format));
    },
    onError: (error) => toast.error('Could not download the image', getErrorMessage(error)),
  });
};
