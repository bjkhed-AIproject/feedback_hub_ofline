import { Heading, Icon, Stack, Text } from '@chakra-ui/react';
import { LuMessageSquareOff } from 'react-icons/lu';
import { PublicShell } from './PublicShell';

/** For a form that does not exist, is not published yet or has been closed. */
export function FormUnavailable() {
  return (
    <PublicShell title="Form not available">
      <Stack gap="3" align="center" textAlign="center" py="6">
        <Icon boxSize="12" color="colorPalette.fg" aria-hidden>
          <LuMessageSquareOff />
        </Icon>
        <Heading as="h1" size="2xl">
          This form is not available
        </Heading>
        <Text color="fg.muted" maxW="sm">
          It may have been closed, or the link may be incomplete. If you scanned a QR code,
          please let the staff know.
        </Text>
      </Stack>
    </PublicShell>
  );
}
