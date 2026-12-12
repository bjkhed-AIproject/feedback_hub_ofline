import { createToaster } from '@chakra-ui/react';

export const toaster = createToaster({
  placement: 'bottom-end',
  pauseOnPageIdle: true,
  max: 4,
});

type ToastType = 'success' | 'error' | 'warning' | 'info';

const show =
  (type: ToastType) =>
  (title: string, description?: string): void => {
    toaster.create({ type, title, description, closable: true });
  };

/** `toast.success('Form published')`, `toast.error('Could not save', getErrorMessage(error))` */
export const toast = {
  success: show('success'),
  error: show('error'),
  warning: show('warning'),
  info: show('info'),
};
