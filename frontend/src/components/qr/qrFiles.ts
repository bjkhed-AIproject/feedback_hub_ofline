import type { QRImageFormat } from '../../types';

// File systems allow 255 bytes per name, and a character can take four.
const MAX_LABEL_CHARACTERS = 60;
const REVOKE_DELAY_MS = 10_000;

/** "Table 5" becomes "qr-Table 5.png", like the name the API suggests. */
export const getImageFileName = (label: string, format: QRImageFormat): string => {
  // Control characters, marks that reverse text direction, and characters Windows forbids.
  const safe = label.replace(/[\p{Cc}‎‏‪-‮⁦-⁩\\/:*?"<>|]/gu, ' ');
  const short = [...safe.replace(/\s+/g, ' ').trim()].slice(0, MAX_LABEL_CHARACTERS).join('');
  return `qr-${short.trim() || 'code'}.${format}`;
};

/** Save the blob as a file through the browser's download. */
export const saveBlob = (blob: Blob, fileName: string): void => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // Some browsers start reading the blob only after the click has been handled.
  window.setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
};

/** Whether the link only works on the computer that runs the app. */
export const isLocalLink = (url: string): boolean => {
  if (!URL.canParse(url)) return false;
  const { hostname } = new URL(url);
  return (
    /(^|\.)localhost$/.test(hostname) ||
    /^127\./.test(hostname) ||
    ['[::1]', '0.0.0.0'].includes(hostname)
  );
};
