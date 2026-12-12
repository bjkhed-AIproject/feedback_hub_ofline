import { Box, Image, Text } from '@chakra-ui/react';
import { Global } from '@emotion/react';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useBlobImageRef } from '../../hooks/useQRCodes';

/** While the sheet is mounted, printing the page prints only the sheet. */
const printStyles = {
  '@media print': {
    'html, body': { background: 'white !important', minHeight: '0 !important' },
    'body > *:not([data-print-sheet])': { display: 'none !important' },
  },
};

export interface PrintSheetProps {
  title: string;
  label: string;
  image: Blob;
  onDone: () => void;
}

/** Invisible on screen. Opens the print dialog once its image has loaded. */
export function PrintSheet({ title, label, image, onDone }: PrintSheetProps) {
  const imageRef = useBlobImageRef(image);

  useEffect(() => {
    window.addEventListener('afterprint', onDone);
    return () => window.removeEventListener('afterprint', onDone);
  }, [onDone]);

  return createPortal(
    <Box
      data-print-sheet
      display="none"
      _print={{ display: 'block' }}
      textAlign="center"
      color="black"
      pt="10mm"
    >
      <Global styles={printStyles} />
      <Text fontSize="28pt" fontWeight="bold" lineHeight="1.2" overflowWrap="anywhere">
        {title}
      </Text>
      <Image
        ref={imageRef}
        alt=""
        boxSize="110mm"
        mx="auto"
        my="6mm"
        onLoad={() => window.print()}
      />
      <Text fontSize="20pt">Scan to leave feedback</Text>
      <Text fontSize="10pt" mt="8mm" overflowWrap="anywhere">
        {label}
      </Text>
    </Box>,
    document.body,
  );
}
