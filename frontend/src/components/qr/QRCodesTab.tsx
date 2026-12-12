import { Alert, Code, Flex, Heading, Stack } from '@chakra-ui/react';
import { useCallback, useState, type ReactNode } from 'react';
import { LuPlus, LuQrCode } from 'react-icons/lu';
import { useQRCodes } from '../../hooks/useQRCodes';
import type { Form, QRCode } from '../../types';
import { AnimatedList } from '../ui/AnimatedList';
import { EmptyState } from '../ui/EmptyState';
import { ErrorState } from '../ui/ErrorState';
import { GradientButton } from '../ui/GradientButton';
import { LoadingState } from '../ui/LoadingState';
import { CreateQRCodeModal } from './CreateQRCodeModal';
import { DeleteQRCodeDialog } from './DeleteQRCodeDialog';
import { PrintSheet } from './PrintSheet';
import { QRCodeCard } from './QRCodeCard';
import { isLocalLink } from './qrFiles';

export interface QRCodesTabProps {
  form: Form;
}

interface PrintJob {
  /** Changes with every click, so the same code can be printed again. */
  id: number;
  label: string;
  image: Blob;
}

function Warning({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Alert.Root status="warning" rounded="xl">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>{title}</Alert.Title>
        <Alert.Description>{children}</Alert.Description>
      </Alert.Content>
    </Alert.Root>
  );
}

export function QRCodesTab({ form }: QRCodesTabProps) {
  const { data: qrCodes, error, refetch } = useQRCodes(form.id);
  const [isCreating, setIsCreating] = useState(false);
  const [toDelete, setToDelete] = useState<QRCode | null>(null);
  const [printJob, setPrintJob] = useState<PrintJob | null>(null);
  const finishPrinting = useCallback(() => setPrintJob(null), []);

  // A cached list stays visible if a refresh fails.
  if (!qrCodes) {
    return error ? (
      <ErrorState
        title="Could not load the QR codes"
        error={error}
        onRetry={() => void refetch()}
      />
    ) : (
      <LoadingState label="Loading the QR codes" />
    );
  }

  const createButton = (
    <GradientButton onClick={() => setIsCreating(true)}>
      <LuPlus aria-hidden /> Create QR code
    </GradientButton>
  );

  return (
    <Stack gap="6">
      {form.status !== 'published' && (
        <Warning title="Customers cannot open this form yet">
          {form.status === 'draft'
            ? 'It is still a draft. Publish it before you put up its QR codes.'
            : 'It is closed. Publish it again so that its QR codes work.'}
        </Warning>
      )}
      {qrCodes.some(({ url }) => isLocalLink(url)) && (
        <Warning title="Phones cannot open these QR codes">
          Their links point to this computer only. Set <Code>FRONTEND_URL</Code> in the backend
          settings to an address that phones can reach, restart the backend, then reload this page
          and download the codes again before you print them.
        </Warning>
      )}

      {qrCodes.length === 0 ? (
        <EmptyState
          icon={<LuQrCode />}
          title="No QR codes yet"
          description="Create one for each place where customers can give feedback, such as a table or the front desk."
          action={createButton}
        />
      ) : (
        <>
          <Flex justify="space-between" align="center" gap="4" wrap="wrap">
            <Heading as="h2" size="lg">
              QR codes ({qrCodes.length})
            </Heading>
            {createButton}
          </Flex>
          <AnimatedList columns={{ base: 1, md: 2, xl: 3 }}>
            {qrCodes.map((qrCode) => (
              <QRCodeCard
                key={qrCode.id}
                qrCode={qrCode}
                onDelete={setToDelete}
                onPrint={({ label }, image) =>
                  setPrintJob((job) => ({ id: (job?.id ?? 0) + 1, label, image }))
                }
              />
            ))}
          </AnimatedList>
        </>
      )}

      {isCreating && <CreateQRCodeModal formId={form.id} onClose={() => setIsCreating(false)} />}
      {toDelete && <DeleteQRCodeDialog qrCode={toDelete} onClose={() => setToDelete(null)} />}
      {printJob && (
        <PrintSheet
          key={printJob.id}
          title={form.title}
          label={printJob.label}
          image={printJob.image}
          onDone={finishPrinting}
        />
      )}
    </Stack>
  );
}
