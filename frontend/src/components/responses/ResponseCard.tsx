import { Box, Flex, Icon, IconButton, Link, Stack, Text } from '@chakra-ui/react';
import { useRef, useState } from 'react';
import { LuMail, LuQrCode, LuStar, LuTrash2, LuUser } from 'react-icons/lu';
import { useDeleteResponse } from '../../hooks/useResponses';
import type { Response } from '../../types';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { GlassCard } from '../ui/GlassCard';
import { AnswerValue } from './AnswerValue';
import { formatDateTime, getMailtoUrl, getRating } from './responseDisplay';
import { RetryAnalysisButton } from './RetryAnalysisButton';
import { SentimentBadge } from './SentimentBadge';

export interface ResponseCardProps {
  response: Response;
  /** Called after the response is deleted and the lists are refreshed. */
  onDeleted?: () => void;
  /** Hide the delete button, for read-only lists such as the dashboard. */
  readOnly?: boolean;
}

/** One customer response. Everything the customer typed is shown as plain text. */
export function ResponseCard({ response, onDeleted, readOnly = false }: ResponseCardProps) {
  const [isConfirming, setIsConfirming] = useState(false);
  const sentimentRef = useRef<HTMLDivElement>(null);
  const deleteResponse = useDeleteResponse();
  const { customer_name: name, customer_email: email, qr_code_label: qrLabel } = response;
  const date = formatDateTime(response.submitted_at);
  const rating = getRating(response.answers);
  const mailto = email ? getMailtoUrl(email) : null;

  const confirmDelete = async () => {
    try {
      await deleteResponse.mutateAsync(response);
    } catch {
      return; // The hook has shown the error.
    }
    // By now the card has usually left the list, so `mutate` callbacks would not run.
    setIsConfirming(false);
    onDeleted?.();
  };

  return (
    <GlassCard hoverable={false} role="article" aria-label={`Response from ${date}`}>
      <Stack gap="4">
        <Flex justify="space-between" align="flex-start" gap="3">
          <Flex align="center" gap="3" wrap="wrap" minW="0">
            <Text fontWeight="semibold" asChild>
              <time dateTime={response.submitted_at}>{date}</time>
            </Text>
            {rating !== null && (
              <Flex align="center" gap="1" role="img" aria-label={`Rating ${rating} out of 5`}>
                <Icon boxSize="4" color="orange.400" fill="currentColor" aria-hidden>
                  <LuStar />
                </Icon>
                <Text as="span" fontWeight="medium" aria-hidden>
                  {rating}
                </Text>
              </Flex>
            )}
            <Flex
              ref={sentimentRef}
              tabIndex={-1}
              outline="none"
              align="center"
              gap="2"
              wrap="wrap"
              aria-live="polite"
            >
              <SentimentBadge sentiment={response.sentiment} />
              <RetryAnalysisButton
                response={response}
                onStarted={() => sentimentRef.current?.focus()}
              />
            </Flex>
          </Flex>
          {!readOnly && (
            <IconButton
              size="sm"
              variant="ghost"
              colorPalette="red"
              flexShrink="0"
              aria-label={`Delete response from ${date}`}
              onClick={() => setIsConfirming(true)}
            >
              <LuTrash2 />
            </IconButton>
          )}
        </Flex>

        <Stack as="dl" gap="3">
          {response.answers.map((answer) => (
            <Box key={answer.question_id}>
              <Text as="dt" color="fg.muted" textStyle="sm" overflowWrap="anywhere">
                {answer.question_label}
              </Text>
              <Box as="dd">
                <AnswerValue answer={answer} />
              </Box>
            </Box>
          ))}
        </Stack>

        {(name || email || qrLabel) && (
          <Flex gap="4" rowGap="1" wrap="wrap" borderTopWidth="1px" pt="3" textStyle="sm">
            {name && (
              <Flex align="center" gap="1.5" minW="0">
                <LuUser role="img" aria-label="Name" />
                <Text as="bdi" overflowWrap="anywhere" minW="0">
                  {name}
                </Text>
              </Flex>
            )}
            {email && (
              <Flex align="center" gap="1.5" minW="0">
                <LuMail role="img" aria-label="Email" />
                {mailto ? (
                  <Link href={mailto} overflowWrap="anywhere" minW="0" variant="underline">
                    {email}
                  </Link>
                ) : (
                  <Text as="bdi" overflowWrap="anywhere" minW="0">
                    {email}
                  </Text>
                )}
              </Flex>
            )}
            {qrLabel && (
              <Flex align="center" gap="1.5" minW="0" color="fg.muted">
                <LuQrCode role="img" aria-label="QR code" />
                <Text as="span" overflowWrap="anywhere" minW="0">
                  {qrLabel}
                </Text>
              </Flex>
            )}
          </Flex>
        )}
      </Stack>

      {!readOnly && (
        <ConfirmDialog
          isOpen={isConfirming}
          onClose={() => setIsConfirming(false)}
          onConfirm={() => void confirmDelete()}
          isLoading={deleteResponse.isPending}
          title="Delete this response?"
          confirmLabel="Delete response"
          description={`The response from ${date} and its sentiment will be deleted. This cannot be undone.`}
        />
      )}
    </GlassCard>
  );
}
