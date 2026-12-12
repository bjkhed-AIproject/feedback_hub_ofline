import { Center, Spinner, Text, VStack, type CenterProps } from '@chakra-ui/react';

export interface LoadingStateProps extends Omit<CenterProps, 'children'> {
  label?: string;
}

export function LoadingState({ label = 'Loading', ...props }: LoadingStateProps) {
  return (
    <Center minH="60" role="status" {...props}>
      <VStack gap="3">
        <Spinner size="lg" color="colorPalette.fg" borderWidth="3px" aria-hidden />
        <Text color="fg.muted" textStyle="sm">
          {label}
        </Text>
      </VStack>
    </Center>
  );
}
