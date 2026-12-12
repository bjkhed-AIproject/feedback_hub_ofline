import { Button, Flex, Heading, HStack, IconButton, Input, Stack, Text } from '@chakra-ui/react';
import { useInView } from 'framer-motion';
import { useRef } from 'react';
import {
  LuCopy,
  LuDownload,
  LuMessageSquare,
  LuPrinter,
  LuScanLine,
  LuTrash2,
} from 'react-icons/lu';
import { useDownloadQRCode, useQRCodeImage } from '../../hooks/useQRCodes';
import { toast } from '../../lib/toast';
import type { QRCode, QRImageFormat } from '../../types';
import { formatResponseCount } from '../forms/formDisplay';
import { GlassCard } from '../ui/GlassCard';
import { QRCodeImage } from './QRCodeImage';

interface DownloadButtonProps {
  qrCode: QRCode;
  format: QRImageFormat;
}

function DownloadButton({ qrCode, format }: DownloadButtonProps) {
  const download = useDownloadQRCode(qrCode, format);
  const name = format.toUpperCase();
  return (
    <Button
      flex="1"
      size="sm"
      variant="outline"
      loading={download.isPending}
      aria-label={`Download ${name} for ${qrCode.label}`}
      onClick={() => download.mutate()}
    >
      <LuDownload aria-hidden /> {name}
    </Button>
  );
}

function LinkField({ qrCode }: { qrCode: QRCode }) {
  const inputRef = useRef<HTMLInputElement>(null);

  const copy = async () => {
    try {
      // Missing on plain http pages other than localhost.
      await navigator.clipboard.writeText(qrCode.url);
      toast.success('Link copied');
    } catch {
      inputRef.current?.select();
      toast.info('Copy the selected link', 'Your browser did not allow copying it for you.');
    }
  };

  return (
    <HStack gap="2">
      <Input
        ref={inputRef}
        size="sm"
        readOnly
        value={qrCode.url}
        aria-label={`Link for ${qrCode.label}`}
        onFocus={(event) => event.target.select()}
      />
      <Button
        size="sm"
        variant="outline"
        aria-label={`Copy link for ${qrCode.label}`}
        onClick={() => void copy()}
      >
        <LuCopy aria-hidden /> Copy
      </Button>
    </HStack>
  );
}

export interface QRCodeCardProps {
  qrCode: QRCode;
  onPrint: (qrCode: QRCode, image: Blob) => void;
  onDelete: (qrCode: QRCode) => void;
}

export function QRCodeCard({ qrCode, onPrint, onDelete }: QRCodeCardProps) {
  const { label } = qrCode;
  const cardRef = useRef<HTMLDivElement>(null);
  // A form can have 200 codes, so images load only when they are about to be seen.
  const isNearView = useInView(cardRef, { once: true, margin: '300px' });
  const { data: image, isError, isFetching, refetch } = useQRCodeImage(qrCode, isNearView);

  return (
    <GlassCard h="full">
      <Stack ref={cardRef} gap="4" h="full">
        <QRCodeImage
          label={label}
          image={image}
          hasError={isError}
          isFetching={isFetching}
          onRetry={() => void refetch()}
        />
        <Heading as="h3" size="md" flex="1" textAlign="center" overflowWrap="anywhere">
          {label}
        </Heading>
        <Flex gap="4" wrap="wrap" justify="center" color="fg.muted" textStyle="sm">
          <HStack gap="1.5">
            <LuScanLine aria-hidden />
            <Text>
              {qrCode.scan_count.toLocaleString()} {qrCode.scan_count === 1 ? 'scan' : 'scans'}
            </Text>
          </HStack>
          <HStack gap="1.5">
            <LuMessageSquare aria-hidden />
            <Text>{formatResponseCount(qrCode.response_count)}</Text>
          </HStack>
        </Flex>
        <LinkField qrCode={qrCode} />
        <HStack gap="2">
          <DownloadButton qrCode={qrCode} format="png" />
          <DownloadButton qrCode={qrCode} format="svg" />
          <IconButton
            size="sm"
            variant="outline"
            disabled={!image}
            aria-label={`Print ${label}`}
            title="Print"
            onClick={() => image && onPrint(qrCode, image)}
          >
            <LuPrinter />
          </IconButton>
          <IconButton
            size="sm"
            variant="ghost"
            colorPalette="red"
            color="red.fg"
            aria-label={`Delete ${label}`}
            title="Delete"
            onClick={() => onDelete(qrCode)}
          >
            <LuTrash2 />
          </IconButton>
        </HStack>
      </Stack>
    </GlassCard>
  );
}
