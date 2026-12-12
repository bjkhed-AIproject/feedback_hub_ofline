import { Badge, Box, Flex, Heading, Text } from '@chakra-ui/react';
import type { UseQueryResult } from '@tanstack/react-query';
import { useId, type ReactNode } from 'react';
import { ErrorState } from '../ui/ErrorState';
import { GlassCard } from '../ui/GlassCard';
import { LoadingState } from '../ui/LoadingState';

export interface QueryContentProps<T> {
  query: UseQueryResult<T>;
  /** What is loaded, in lower case, such as "recent reviews". */
  subject: string;
  children: (data: T) => ReactNode;
}

/** Loading, error and content of one query. Old data stays visible while new data loads. */
export function QueryContent<T>({ query, subject, children }: QueryContentProps<T>) {
  const { data, error, isPlaceholderData } = query;
  const retry = () => void query.refetch();

  if (data === undefined) {
    return error ? (
      <ErrorState title={`Could not load ${subject}`} error={error} onRetry={retry} />
    ) : (
      <LoadingState minH="40" label={`Loading ${subject}`} />
    );
  }
  return (
    <>
      {error && (
        <Box mb="4">
          <ErrorState
            title={`Could not update ${subject}`}
            message="You are seeing older data."
            onRetry={retry}
          />
        </Box>
      )}
      <Box
        aria-busy={isPlaceholderData}
        opacity={isPlaceholderData ? 0.5 : 1}
        transition="opacity 0.2s"
      >
        {children(data)}
      </Box>
    </>
  );
}

export interface AnalyticsSectionProps<T> extends QueryContentProps<T> {
  title: string;
  description?: ReactNode;
  /** Short label next to the title, such as "All time". */
  badge?: string;
  action?: ReactNode;
}

/** A dashboard card with a heading that loads and fails on its own. */
export function AnalyticsSection<T>({
  title,
  description,
  badge,
  action,
  ...content
}: AnalyticsSectionProps<T>) {
  const titleId = useId();
  return (
    <GlassCard hoverable={false} role="region" aria-labelledby={titleId} minW="0">
      <Flex justify="space-between" align="flex-start" wrap="wrap" gap="3" mb="4">
        <Box minW="0">
          <Flex align="center" gap="2" wrap="wrap">
            <Heading as="h2" size="md" id={titleId}>
              {title}
            </Heading>
            {badge && <Badge rounded="full">{badge}</Badge>}
          </Flex>
          {description && (
            <Text color="fg.muted" textStyle="sm">
              {description}
            </Text>
          )}
        </Box>
        {action}
      </Flex>
      <QueryContent {...content} />
    </GlassCard>
  );
}
