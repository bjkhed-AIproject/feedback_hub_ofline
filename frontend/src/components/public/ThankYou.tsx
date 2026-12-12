import { Button, Heading, Icon, Stack, Text } from '@chakra-ui/react';
import { useEffect, useRef } from 'react';
import { LuCircleCheck } from 'react-icons/lu';

export const DEFAULT_THANK_YOU =
  'Your feedback has been sent. Thank you for taking the time to help us improve.';

export interface ThankYouProps {
  /** The form owner's text. Shown as plain text with its line breaks. */
  message: string | null;
  /** Starts a new, empty response. */
  onRestart: () => void;
}

export function ThankYou({ message, onRestart }: ThankYouProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Screen readers announce the new screen, and keyboard users start from here.
  useEffect(() => headingRef.current?.focus(), []);

  return (
    <Stack gap="4" align="center" textAlign="center" py="6">
      <Icon boxSize="14" color="green.500" aria-hidden>
        <LuCircleCheck />
      </Icon>
      <Heading as="h1" size="2xl" ref={headingRef} tabIndex={-1} outline="none">
        Thank you!
      </Heading>
      <Text whiteSpace="pre-wrap" overflowWrap="anywhere" textStyle="lg" maxW="md">
        {message?.trim() || DEFAULT_THANK_YOU}
      </Text>
      <Button variant="ghost" size="sm" mt="4" onClick={onRestart}>
        Send another response
      </Button>
    </Stack>
  );
}
