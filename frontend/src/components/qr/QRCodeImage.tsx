import { Button, Center, Image, Spinner, Text, VStack } from '@chakra-ui/react';
import { useBlobImageRef } from '../../hooks/useQRCodes';

export interface QRCodeImageProps {
  label: string;
  image: Blob | undefined;
  hasError: boolean;
  isFetching: boolean;
  onRetry: () => void;
}

/** Preview of one QR code with its own loading and error state. */
export function QRCodeImage({ label, image, hasError, isFetching, onRetry }: QRCodeImageProps) {
  const imageRef = useBlobImageRef(image);

  if (image) {
    // Always on white: scanners need the light border, also in dark mode.
    return (
      <Image ref={imageRef} alt={`QR code for ${label}`} boxSize="48" mx="auto" rounded="xl" bg="white" />
    );
  }
  return (
    <Center boxSize="48" mx="auto" rounded="xl" bg="bg.muted" p="4">
      {hasError ? (
        <VStack gap="3" role="alert" textAlign="center">
          <Text textStyle="sm">Could not load the image</Text>
          <Button
            size="sm"
            variant="outline"
            loading={isFetching}
            aria-label={`Try again to load the image for ${label}`}
            onClick={onRetry}
          >
            Try again
          </Button>
        </VStack>
      ) : (
        <Spinner role="img" aria-label={`Loading the image for ${label}`} color="colorPalette.fg" />
      )}
    </Center>
  );
}
